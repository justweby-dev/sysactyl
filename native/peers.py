"""One private mTLS identity pair per remote Sysactyl worker. No public listener by default."""
import contextlib
import ipaddress
import json
import os
from pathlib import Path
import re
import socketserver
import stat
import ssl
import subprocess
import sys
import tempfile
import threading

BASE=Path('/var/lib/sysactyl-host')
PORT=9443


def check(value,message):
    if not value:
        raise ValueError(message)


def endpoint(identifier,address):
    check(re.fullmatch('[1-9][0-9]{0,8}',identifier),'Use the numeric node ID from Admin > Nodes.')
    ip=ipaddress.IPv4Address(address)
    check(any(ip in ipaddress.ip_network(cidr) for cidr in ['10.0.0.0/8','172.16.0.0/12','192.168.0.0/16','127.0.0.0/8']),
          'Use a private VPN or LAN IPv4 address.')
    return {'id':identifier,'host':str(ip)}


def generate(identifier,address):
    identity=endpoint(identifier,address)
    with tempfile.TemporaryDirectory() as name:
        d=Path(name)
        def sslcmd(*args):
            subprocess.run(['openssl',*args],cwd=d,stdout=subprocess.DEVNULL,stderr=subprocess.PIPE,check=True,timeout=30)
        def pem(path):
            return (d/path).read_text()
        sslcmd('req','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:P-256','-nodes','-days','400',
               '-keyout','root.key','-out','root.crt','-subj','/CN=Sysactyl-node-'+identifier,
               '-addext','basicConstraints=critical,CA:TRUE','-addext','keyUsage=critical,keyCertSign,cRLSign')
        def issue(role,alt):
            sslcmd('req','-newkey','ec','-pkeyopt','ec_paramgen_curve:P-256','-nodes','-keyout',role+'.key',
                   '-out',role+'.csr','-subj','/CN=sysactyl-'+role+'-'+identifier)
            (d/'usage').write_text('basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage='+role+'Auth\nsubjectAltName='+alt+'\n')
            sslcmd('x509','-req','-in',role+'.csr','-CA','root.crt','-CAkey','root.key','-CAcreateserial',
                   '-days','365','-sha256','-extfile','usage','-out',role+'.crt')
            return {**identity,'ca':pem('root.crt'),'cert':pem(role+'.crt'),'key':pem(role+'.key')}
        return issue('client','DNS:panel-'+identifier),issue('server','IP:'+address)


def save(path,identity,client=False):
    with path.open('x') as f:
        os.fchmod(f.fileno(),0o400)
        json.dump(identity,f)
        f.flush()
        os.fsync(f.fileno())
        if client:
            os.fchown(f.fileno(),1000,1000)


def pair(identifier,address):
    client,server=generate(identifier,address)
    panel=BASE/'ipc'/('peer-'+identifier+'.json')
    node=BASE/('worker-'+identifier+'.json')
    check(not panel.exists() and not node.exists(),'Existing identity found. Back it up and follow the rotation steps.')
    save(node,server)
    save(panel,client,client=True)
    print('Transfer this private worker bundle over SSH, then remove the transport copy:',node)


def load_identity(path):
    check(path.is_absolute(),'Use an absolute worker bundle path.')
    flags=os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK|os.O_CLOEXEC
    with os.fdopen(os.open(path,flags),'rb') as fh:
        st=os.fstat(fh.fileno())
        check(stat.S_ISREG(st.st_mode) and st.st_uid==0 and st.st_nlink==1 and
              stat.S_IMODE(st.st_mode) in (0o400,0o600) and 0<st.st_size<=32768,
              'Require a root-owned, private worker bundle with mode 0400 or 0600.')
        identity=json.loads(fh.read(32769))
    check(isinstance(identity,dict) and set(identity)=={'id','host','ca','key','cert'}
          and all(type(x) is str for x in identity.values()),'Malformed worker bundle.')
    endpoint(identity['id'],identity['host'])
    return identity


def context(identity):
    endpoint(identity['id'],identity['host'])
    ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.minimum_version=ssl.TLSVersion.TLSv1_3
    ctx.verify_mode=ssl.CERT_REQUIRED
    ctx.load_verify_locations(cadata=identity['ca'])
    with tempfile.TemporaryDirectory() as tmp:
        key,cert=Path(tmp)/'key',Path(tmp)/'cert'
        key.write_text(identity['key'])
        cert.write_text(identity['cert'])
        ctx.load_cert_chain(cert,key)
    return ctx


class Listener(socketserver.ThreadingMixIn,socketserver.TCPServer):
    daemon_threads=True
    allow_reuse_address=True
    request_queue_size=32
    def __init__(self,identity,handler,port=PORT):
        self.tls=context(identity)
        self.identifier=identity['id']
        self.capacity=threading.BoundedSemaphore(24)
        super().__init__((identity['host'],port),handler)
    def process_request(self,request,address):
        if self.capacity.acquire(blocking=False):
            try:
                super().process_request(request,address)
            except BaseException:
                self.capacity.release()
                raise
        else:
            self.shutdown_request(request)
    def process_request_thread(self,request,address):
        try:
            request.settimeout(5)
            with self.tls.wrap_socket(request,server_side=True) as stream:
                if ('DNS','panel-'+self.identifier) not in stream.getpeercert().get('subjectAltName',()):
                    return
                stream.settimeout(30)
                self.finish_request(stream,address)
        except (OSError,ssl.SSLError):
            pass
        finally:
            self.shutdown_request(request)
            self.capacity.release()


def listen(handler):
    file=BASE/'listener.json'
    if not file.exists():
        return
    server=Listener(load_identity(file),handler)
    threading.Thread(target=server.serve_forever,daemon=True).start()
    print('Private worker listener enabled for node',server.identifier,flush=True)


if __name__=='__main__':
    os.umask(0o077)
    check(os.geteuid()==0,'Run from the root management script.')
    if len(sys.argv)==4 and sys.argv[1]=='pair':
        pair(*sys.argv[2:])
    elif len(sys.argv)==3 and sys.argv[1]=='join':
        identity=load_identity(Path(sys.argv[2]))
        context(identity)
        dest=BASE/'listener.json'
        if dest.exists():
            check(load_identity(dest)==identity,'Worker already paired. Follow the rotation steps.')
        else:
            save(dest,identity)
    else:
        sys.exit('Use pair NODE_ID VPN_IP or join /absolute/path/to/bundle.json')
