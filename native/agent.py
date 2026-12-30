"""Local-only Sysactyl node service. The panel never mounts the Docker socket."""
import contextlib
import http.client
from http.server import BaseHTTPRequestHandler
import ipaddress
import json
import os
import re
import socket
import socketserver
import subprocess
import threading
import time

IMAGE = 'sysactyl-native:local'
PREFIX = 'sysactyl-n-'
TAG = 'lol.swyve.sysactyl'
SOCKET = '/run/sysactyl/control.sock'
ENGINE = '/var/run/docker.sock'
RUNTIMES = {
    'node': ('node:24-bookworm-slim', 'js'),
    'python': ('python:3.12-slim-bookworm', 'py'),
    'jar': ('eclipse-temurin:21-jre', 'jar'),
    'paper': ('eclipse-temurin:21-jre', 'jar'),
}
MAX = 24 * 1024**2
LOCKS = [threading.RLock() for _ in range(128)]
SLOTS = threading.BoundedSemaphore(10)
SECURE = ['--read-only', '--cap-drop=ALL', '--security-opt=no-new-privileges:true',
          '--log-driver=local', '--log-opt=max-size=8m', '--log-opt=max-file=2']
DISK_COMMANDS = {'read','write','delete','mkdir','rename','list','backup','backups','dropBackup','restore'}


class Problem(Exception):
    pass


def check(condition, msg='Invalid node request'):
    if not condition:
        raise Problem(msg)


def validate(s):
    check(isinstance(s, dict) and re.fullmatch('[0-9a-f]{32}', s.get('key','')))
    check(s.get('runtime') in RUNTIMES)
    ext = RUNTIMES[s['runtime']][1]
    check(re.fullmatch(r'[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,58}\.' + ext, s['entry']))
    if s['runtime'] == 'paper':
        check(s['entry']=='server.jar' and s.get('eula') is True and re.fullmatch(r'1\.21\.[0-9]{1,2}',s.get('version','')))
    for key,low,high in [('ram',1,512),('disk',1,8192),('cpu',10,6400),('port',1024,65535),('inside',1024,65535)]:
        check(type(s.get(key)) is int and low <= s[key] <= high)
    check(s['port'] not in (2022,3030,2375,2376,8080))
    check(str(ipaddress.IPv4Address(s['ip'])) == s['ip'])
    return PREFIX + s['key']


def docker(*args, data=None, timeout=45, missing=False, merge=False):
    try:
        r = subprocess.run(['docker', *args], input=data, stdin=None if data is not None else subprocess.DEVNULL,
                           stdout=subprocess.PIPE, stderr=subprocess.STDOUT if merge else subprocess.PIPE,
                           timeout=timeout, check=False)
    except subprocess.TimeoutExpired:
        raise Problem('Docker timed out. Inspect the node before retrying.')
    if r.returncode:
        msg = (r.stderr or b'').decode('utf8','replace').lower()
        if missing and ('no such' in msg or 'not found' in msg):
            return None
        if 'port is already allocated' in msg or 'address already in use' in msg:
            raise Problem('Host port busy. Stop the conflicting service or remove this deployment.')
        if 'cannot assign requested address' in msg:
            raise Problem('Use an address on the VPS, or bind 0.0.0.0 with a public alias.')
        if 'pull' in args or 'no such image' in msg:
            raise Problem('Image unavailable. Check registry access and retry.')
        raise Problem('Docker could not finish ' + args[0] + '. Check the node service and disk.')
    return r.stdout.decode('utf8','replace')


def inspect(kind, name, key):
    raw = docker(kind, 'inspect', name, missing=True)
    if raw is None:
        return None
    value = json.loads(raw)[0]
    labels = (value.get('Config', value).get('Labels') or {})
    check(labels.get(TAG) == key, 'Name in use by an unmanaged resource')
    return value


def label(s):
    return ['--label', TAG+'='+s['key']]


def disk(name, s, op, a=None):
    opts = ['run','--rm','-i',*SECURE,'--user=1000:1000','--pids-limit=48',
            '--cpus=1','--memory=640m','--network=' + ('bridge' if op=='seed' and s['runtime']=='paper' else 'none'),
            '--mount',f'type=volume,src={name}-data,dst=/data']
    if op in ('backup','restore','backups','dropBackup','seed'):
        opts += ['--mount',f'type=volume,src={name}-backup,dst=/backup']
    opts += ['--entrypoint','python3',IMAGE,'/opt/sysactyl/disk.py']
    status = json.loads(docker(*opts, data=json.dumps([op, a or {}, s]).encode(), timeout=570))
    check('error' not in status, status.get('error'))
    return status


def create(name, s):
    key=s['key']
    prior=inspect('container',name,key)
    if prior:
        check(prior['Config']['Labels'][TAG+'.spec'] == json.dumps(s,sort_keys=True), 'Deployment settings changed')
        return prior
    image=RUNTIMES[s['runtime']][0]
    if docker('image','inspect',image,missing=True) is None:
        docker('pull', image, timeout=300)
    for suffix in ('-data','-backup'):
        if not inspect('volume', name+suffix, key):
            docker('volume','create',*label(s),name+suffix)
            check(inspect('volume', name+suffix, key))
    if not inspect('network',name,key):
        docker('network','create',*label(s),'--opt','com.docker.network.bridge.enable_icc=false',name)
    disk(name,s,'seed')
    runtime=s['runtime']
    start={'node':['node','--',s['entry']], 'python':['python3','-u',s['entry']]}
    command=start.get(runtime, ['java','-Xms128M',f"-Xmx{int(s['ram']*768)}M",'-jar',s['entry'],'nogui'])
    docker('create','--name',name,*label(s),'--label',TAG+'.spec='+json.dumps(s,sort_keys=True),
           *SECURE,'--init','--interactive','--restart='+('unless-stopped' if s.get('restart') is True else 'no'),'--user=1000:1000','--pids-limit=256','--network',name,
           '--memory',str(s['ram'])+'g','--memory-swap',str(s['ram'])+'g','--cpus',str(s['cpu']/100),
           '--tmpfs','/tmp:rw,nosuid,nodev,size=128m,mode=1777','--workdir','/data','--env','HOME=/data',
           '--env','PORT='+str(s['inside']),'--env','SERVER_PORT='+str(s['inside']),
           '--mount',f'type=volume,src={name}-data,dst=/data','--stop-timeout=35',
           '--publish',f"{s['ip']}:{s['port']}:{s['inside']}/tcp",image,*command)
    return inspect('container',name,key)


class Engine(http.client.HTTPConnection):
    def connect(self):
        self.sock=socket.socket(socket.AF_UNIX)
        self.sock.settimeout(10)
        self.sock.connect(ENGINE)


def stats(c):
    engine=Engine('localhost')
    try:
        engine.request('GET','/containers/'+c['Id']+'/stats?stream=false')
        r=engine.getresponse()
        check(r.status==200,'Stats unavailable')
        raw=json.loads(r.read(2*1024**2))
        cur,old=raw['cpu_stats'],raw['precpu_stats']
        elapsed=cur['system_cpu_usage']-old['system_cpu_usage']
        used=cur['cpu_usage']['total_usage']-old['cpu_usage']['total_usage']
        check(elapsed>0 and used>=0,'Waiting for another CPU sample')
        cpu=round(100*used*(cur.get('online_cpus') or len(cur['cpu_usage'].get('percpu_usage',[])) or 1)/elapsed,3)
        mem=raw['memory_stats']
        cache=mem.get('stats',{}).get('inactive_file',mem.get('stats',{}).get('total_inactive_file',0))
        nets=list(raw.get('networks',{}).values())
        return {'cpu':cpu,'ram':max(0,mem['usage']-cache),'rx':sum(n['rx_bytes'] for n in nets),'tx':sum(n['tx_bytes'] for n in nets)}
    finally:
        engine.close()


def send(c,line):
    check(type(line) is str and 0<len(line)<=512 and not re.search(r'[\0-\x1f\x7f]',line),'Enter one console command')
    check(c['State']['Running'],'Start the server first')
    # Only the managed container's existing stdin is attached. No host shell.
    with socket.socket(socket.AF_UNIX) as sock:
        sock.settimeout(5)
        sock.connect(ENGINE)
        uri='/containers/'+c['Id']+'/attach?stream=true&stdin=true&stdout=false&stderr=false'
        sock.sendall(('POST '+uri+' HTTP/1.1\r\nHost: localhost\r\nConnection: Upgrade\r\nUpgrade: tcp\r\nContent-Length: 0\r\n\r\n').encode())
        buf=b''
        while b'\r\n\r\n' not in buf:
            chunk=sock.recv(4096)
            check(chunk and len(buf)<16384,'Attach failed')
            buf+=chunk
        check(b' 101 ' in buf.split(b'\r\n')[0], 'Container input unavailable')
        sock.sendall(line.encode()+b'\n')
        sock.shutdown(socket.SHUT_WR)
        time.sleep(.12)
    return {'message':'Sent to server input'}


def transfer(name,s,op,a):
    side=name+'-sftp'
    ssh=inspect('container',side,s['key'])
    if ssh and (op=='sftpClose' or not ssh['State']['Running']):
        docker('rm','-f',ssh['Id'])
        ssh=None
    if op=='sftpOpen':
        check(not ssh,'Close the existing session first')
        pub=a.get('publicKey','').strip().split()
        check(len(pub)>=2 and pub[0]=='ssh-ed25519' and re.fullmatch(r'AAAAC3NzaC1lZDI1NTE5AAAAI[A-Za-z0-9+/]{43}',pub[1]), 'Paste one OpenSSH Ed25519 public key')
        check(disk(name,s,'disk')['disk'] < s['disk']*1024**3,'Storage limit reached')
        docker('run','-d','--name',side,*label(s),*SECURE,'--network',name,
               '--memory=128m','--pids-limit=40','--cpus=0.5','--cap-add=SYS_CHROOT','--cap-add=SETUID',
               '--cap-add=SETGID','--cap-add=CHOWN','--cap-add=DAC_OVERRIDE',
               '--tmpfs','/run:rw,nosuid,nodev,size=8m,mode=755','--env','PLAYER_KEY='+' '.join(pub[:2]),
               '--mount',f'type=volume,src={name}-data,dst=/jail/data',
               '-p',s['ip']+'::2222/tcp','--entrypoint','python3',IMAGE,'/opt/sysactyl/sftp.py')
        time.sleep(.8)
        ssh=inspect('container',side,s['key'])
        check(ssh and ssh['State']['Running'],'SFTP failed to start')
    if not ssh:
        return {'active':False}
    fingerprint=docker('exec',ssh['Id'],'ssh-keygen','-lf','/run/host.pub').split()[1]
    return {'active':True,'fingerprint':fingerprint,'port':ssh['NetworkSettings']['Ports']['2222/tcp'][0]['HostPort'],
            'started':ssh['State']['StartedAt']}


def remove(name,s,c):
    key=s['key']
    transfer(name,s,'sftpClose',{})
    if c:
        if c['State']['Running']:
            docker('stop',c['Id'],timeout=55)
        docker('rm',c['Id'])
    if inspect('network',name,key):
        docker('network','rm',name)
    for suffix in ('-data','-backup'):
        if inspect('volume',name+suffix,key):
            docker('volume','rm',name+suffix)
    return {'removed':True}


def operation(s,op,a):
    if op=='health':
        return {'version':docker('version','--format','{{.Server.Version}}').strip()}
    name=validate(s)
    with LOCKS[int(s['key'][:4],16)%len(LOCKS)]:
        c=inspect('container',name,s['key'])
        if op=='remove':
            return remove(name,s,c)
        if op=='deploy':
            c=create(name,s)
            if s['runtime']!='jar' and not c['State']['Running']:
                docker('start',c['Id'])
            return {'created':True}
        check(c, 'Managed container missing. Check the node.')
        check(c['Config']['Labels'][TAG+'.spec']==json.dumps(s,sort_keys=True), 'Container configuration mismatch')
        active=c['State']['Running']
        if op in ('sftp','sftpOpen','sftpClose'):
            return transfer(name,s,op,a)
        if op in DISK_COMMANDS:
            if op in ('backup','restore'):
                check(not active,'Stop the server before taking or restoring a snapshot')
                check(not transfer(name,s,'sftp',{})['active'],'Close SFTP first')
            return disk(name,s,op,a)
        if op=='logs':
            text=docker('logs','--tail','140',c['Id'],merge=True)
            return {'text':text[-60000:],'status':c['State']['Status'],'exit':c['State']['ExitCode']}
        if op=='command':
            return send(c,a.get('line'))
        if op in ('stop','start','restart','kill'):
            if op in ('start','restart'):
                check(disk(name,s,'disk')['disk'] < s['disk']*1024**3,'Storage limit reached')
            if op=='restart' or active!=(op=='start'):
                docker(op,c['Id'],timeout=70)
            return {'message':'Power request completed'}
        if op in ('metrics','guard'):
            size=disk(name,s,'disk')['disk']
            if size > s['disk']*1024**3:
                transfer(name,s,'sftpClose',{})
                if active:
                    docker('stop',c['Id'],timeout=60)
                active=False
            if op=='guard':
                return {}
            measured=stats(c) if active else {'cpu':0,'ram':0,'rx':0,'tx':0}
            return dict(measured,disk=size,status='running' if active else 'stopped',since=c['State']['StartedAt'] if active else None)
        raise Problem('Unknown action')


class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):
        pass

    def do_POST(self):
        try:
            self.connection.settimeout(60)
            check(self.path=='/' and 0<int(self.headers['Content-Length'])<=MAX)
            body=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
            check(SLOTS.acquire(timeout=2),'Node busy, try again')
            try:
                result=operation(body.get('server'),body.get('op'),body.get('args') or {})
            finally:
                SLOTS.release()
            payload=json.dumps(result).encode()
        except Problem as e:
            payload=json.dumps({'error':str(e)}).encode()
        except Exception as e:
            print('Node operation failed:',type(e).__name__,flush=True)
            payload=b'{"error":"Node operation unavailable. Check the node log."}'
        self.send_response(200)
        self.send_header('Content-Type','application/json')
        self.send_header('Content-Length',str(len(payload)))
        self.end_headers()
        with contextlib.suppress(BrokenPipeError):
            self.wfile.write(payload)


class Server(socketserver.ThreadingMixIn,socketserver.UnixStreamServer):
    daemon_threads=True


def guard():
    while True:
        time.sleep(45)
        try:
            keys = set(docker('ps','--filter','label='+TAG,'--format','{{.Label "'+TAG+'"}}').splitlines())
            for key in keys:
                if not re.fullmatch('[0-9a-f]{32}',key):
                    continue
                try:
                    data=inspect('container',PREFIX+key,key)
                    if data:
                        operation(json.loads(data['Config']['Labels'][TAG+'.spec']),'guard',{})
                except Exception as e:
                    print('Volume check failed:',type(e).__name__,flush=True)
        except Exception as e:
            print('Storage check failed:',type(e).__name__,flush=True)


if __name__=='__main__':
    with contextlib.suppress(FileNotFoundError):
        os.unlink(SOCKET)
    os.umask(0o077)
    with Server(SOCKET,Handler) as service:
        os.chmod(SOCKET,0o600)
        os.chown(SOCKET,1000,1000)
        threading.Thread(target=guard,daemon=True).start()
        service.serve_forever()
