"""Opt-in, single-host functional test. Keep all runtime files inside an ephemeral GitHub runner."""
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import socket
import struct
import subprocess as sp
import sys
import tempfile
import time
import urllib.request

def check(ok,reason):
    if not ok:
        raise RuntimeError(reason)

def run(*args,data=None,timeout=150):
    p=sp.run(args,input=data,text=True,capture_output=True,timeout=timeout)
    check(p.returncode==0,str(args[0])+' failed ('+str(p.returncode)+')')
    return p.stdout

def call(s,op,**args):
    payload=json.dumps(dict(server=s,op=op,args=args))
    r=json.loads(run('sudo','-n','curl','-fsS','--unix-socket','/var/lib/sysactyl-host/ipc/control.sock',
                     '-H','Content-Type: application/json','--data-binary','@-','http://localhost/',data=payload,timeout=960))
    check('error' not in r,r.get('error'))
    return r

def value(n):
    return bytes([n]) if n<128 else bytes([128|(n&127)])+value(n>>7)

def status(s):
    addr=('127.0.0.1',s['port'])
    if s.get('kit')=='bedrock':
        magic=bytes.fromhex('00ffff00fefefefefdfdfdfd12345678')
        with socket.socket(socket.AF_INET,socket.SOCK_DGRAM) as c:
            c.settimeout(2)
            c.connect(addr)
            c.send(b'\x01'+struct.pack('>Q',int(time.time()*1000))+magic+secrets.token_bytes(8))
            res=c.recv(4096)
            if res[:1]!=b'\x1c' or res[17:33]!=magic or res[35:40]!=b'MCPE;':
                return None
            return res[35:].decode().split(';')[3][:36]
    with socket.create_connection(addr,timeout=3) as c:
        hello=b'\0'+value(769)+b'\x09localhost'+struct.pack('>H',s['port'])+b'\x01'
        c.sendall(value(len(hello))+hello+b'\x01\x00')
        with c.makefile('rb') as f:
            def number():
                n=0
                for i in range(5):
                    b=f.read(1)
                    if not b:
                        raise EOFError()
                    n|=(b[0]&127)<<(i*7)
                    if b[0]<128:
                        return n
                raise ValueError()
            if number()>1048576 or number()!=0:
                return None
            length=number()
            if 0<length<=1048576:
                return json.loads(f.read(length))['version']['name'][:55]

def ready(s,first=False):
    end=time.monotonic()+(540 if first else 240)
    while time.monotonic()<end:
        time.sleep(4)
        logs=call(s,'logs')
        check(logs['status'] not in ('dead','exited'),'Exited '+str(logs['exit']))
        try:
            version=status(s)
            if version and re.search(r'Done \(|Server started|Server is now running',logs['text'],re.I):
                return version
        except (OSError,ValueError,KeyError,EOFError,IndexError):
            continue
    raise RuntimeError('No ready message and status packet')

def fetch(url,host,sha=None):
    check(url.startswith('https://'+host+'/'),'Unexpected source')
    with urllib.request.urlopen(url,timeout=80) as r:
        check(r.url.startswith('https://'+host+'/'),'Unexpected redirect')
        content=r.read(128*1024*1024)
    if sha:
        check(hashlib.sha1(content).hexdigest()==sha,'Publisher metadata mismatch')
    return content

def upload(s,version):
    manifest=json.loads(fetch('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json','piston-meta.mojang.com'))
    record=next(i for i in manifest['versions'] if i['id']==version)
    dl=json.loads(fetch(record['url'],'piston-meta.mojang.com',record['sha1']))['downloads']['server']
    jar=fetch(dl['url'],'piston-data.mojang.com',dl['sha1'])
    check(len(jar)==dl['size'],'Size mismatch')
    with tempfile.TemporaryDirectory() as td:
        key=td+'/key'
        file=td+'/vanilla.jar'
        Path(file).write_bytes(jar)
        run('ssh-keygen','-q','-t','ed25519','-f',key,'-N','')
        session=call(s,'sftpOpen',publicKey=Path(key+'.pub').read_text())
        try:
            port=str(session['port'])
            hosts=td+'/hosts'
            Path(hosts).write_text(run('ssh-keyscan','-t','ed25519','-p',port,'127.0.0.1'))
            check(session['fingerprint'] in run('ssh-keygen','-lf',hosts),'SFTP identity mismatch')
            run('sftp','-q','-oIdentitiesOnly=yes','-oStrictHostKeyChecking=yes','-oUserKnownHostsFile='+hosts,
                '-P',port,'-i',key,'-b','-','player@127.0.0.1',data='put '+file+' '+s['entry']+'\n')
        finally:
            call(s,'sftpClose')

def test(t,kit):
    k=t['kit']
    s={p:t[p] for p in ('runtime','entry','inside','version','cpu')}
    s.update(key=secrets.token_hex(16),eula=True,guarded=True,mbps=100,ip='127.0.0.1',port=29000+t['id'],
             ram=max(kit.get('ram',2),3),disk=max(kit.get('disk',2),2),restart=False)
    if kit:
        s.update(kit=k,extra=[])
    result=dict(profile=k,passed=False,stage='deploy')
    try:
        call(s,'deploy')
        if kit and not kit.get('auto'):
            result['stage']='SFTP upload'
            result['upload']='Vanilla '+{'sponge':'1.16.5','mohist':'1.20.4','arclight':'1.20.4'}.get(k,'1.21.4')
            upload(s,result['upload'].split()[1])
            call(s,'start')
        result['stage']='startup'
        result['version']=ready(s,True)
        result['stage']='metrics'
        metrics=call(s,'metrics')
        result['memoryMiB']=metrics['ram']//1048576
        check(metrics['ram']>0 and metrics['disk']>0 and metrics['status']=='running','Missing metrics')
        result['stage']='console'
        call(s,'command',line='list')
        for i in range(18):
            time.sleep(1)
            if re.search(r'\d+\s*(?:/|of a max|of a maximum|out of).*players|players online|players connected',call(s,'logs')['text'],re.I):
                break
        else:
            raise RuntimeError('Player list not received')
        result['stage']='restart'
        call(s,'restart')
        check(ready(s)==result['version'],'Version changed after restart')
        call(s,'stop')
        result['stage']='world'
        path='world/level.dat'
        if k=='bedrock':
            worlds=call(s,'list',path='worlds')['items']
            path='worlds/'+next(item['name'] for item in worlds if item['type']=='folder')+'/level.dat'
        world=call(s,'read',path=path)
        check(world['data'],'No world data')
        result['stage']='backup'
        backup=call(s,'backup')['id']
        call(s,'write',path='after-snapshot.txt',data=base64.b64encode(b'probe').decode())
        result['stage']='restore'
        call(s,'restore',backup=backup)
        check(call(s,'read',path=path)['hash']==world['hash'],'World changed')
        check(not any(x['name']=='after-snapshot.txt' for x in call(s,'list',path='')['items']),'Restore did not replace files')
        call(s,'dropBackup',backup=backup)
        result.update(stage='complete',passed=True)
    except Exception as err:
        result['error']=str(err)[:150] or type(err).__name__
        try:
            logs=call(s,'logs')['text'].splitlines()
            lines=[x for x in logs if re.search('error|fail|denied|read-only|exception|starting|Done |players|version|started',x,re.I)
                   and not re.search(r'pass(word)?|credentials|secret|token|https?://|private key',x,re.I)]
            print('Diagnostic',k,[x[-165:] for x in lines[-5:]],flush=True)
        except Exception:
            pass
    finally:
        try:
            check(call(s,'remove')['removed'],'cleanup')
        except Exception:
            result.update(passed=False,cleanup='failed')
    print('MC-RESULT',json.dumps(result),flush=True)
    return result

if __name__=='__main__':
    check(not sys.flags.optimize and os.environ.get('RUNNER_ENVIRONMENT')=='github-hosted' and
          os.environ.get('SYSACTYL_ACCEPT_MINECRAFT_EULA')=='yes','Use only the opt-in disposable lab')
    catalog=json.loads(Path('native/catalog.json').read_text())
    profiles=json.loads(run('node','.github/profiles.mjs'))
    selected={t['kit']:t for t in profiles if t['runtime']=='paper' or catalog.get(t['kit'],{}).get('eula')}
    check(len(selected)==16 and all(k in selected for k in sys.argv[1:]) and len(sys.argv)>1,'Invalid selection')
    results=[test(selected[k],catalog.get(k,{})) for k in sys.argv[1:]]
    Path('minecraft.json').write_text(json.dumps(results,indent=2))
    sys.exit(int(not all(r['passed'] for r in results)))
