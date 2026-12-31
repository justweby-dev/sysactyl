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

def status(s,roster=False):
    addr=('127.0.0.1',s['port'])
    if s.get('kit')=='bedrock':
        # A current Bedrock server answers NetherNet signaling over HTTP. Verify both publishers.
        request=urllib.request.Request('http://127.0.0.1:'+str(s['port'])+'/v1/join',headers={'Accept':'application/json'})
        with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(request,timeout=4) as res:
            body=res.read(65536).strip()
            # The Bedrock protocol defines any 2xx from GET /v1/join as a positive capability reply.
            print('Bedrock capability',res.status,'body bytes',len(body),res.headers.get_content_type(),flush=True)
            check(200<=res.status<300 and res.geturl()==request.full_url,'No Bedrock signalling reply')
            version='NetherNet HTTP '+str(res.status)
            if body:
                info=json.loads(body)
                check(isinstance(info.get('protocol'),int) and info.get('version'),'Invalid Bedrock metadata')
                version+=' '+str(info['version'])[:25]
            else:
                version+=' (no metadata)'
        mapping=json.loads(run('docker','inspect','--format','{{json .NetworkSettings.Ports}}','sysactyl-n-'+s['key']))
        for protocol in ['tcp','udp']:
            check(any(p['HostPort']==str(s['port']) for p in mapping['19132/'+protocol]),'Missing published port')
        return version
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
                packet=json.loads(f.read(length))
                return packet['players'] if roster else packet['version']['name'][:55]

def ready(s,first=False):
    bedrock=s.get('kit')=='bedrock'
    end=time.monotonic()+(540 if first else 240)
    attempts=0
    last='no reply'
    while time.monotonic()<end:
        time.sleep(4)
        logs=call(s,'logs')
        check(logs['status'] not in ('dead','exited'),'Exited '+str(logs['exit']))
        try:
            version=status(s)
            if version and re.search(r'Done \(|Server started|Server is now running',logs['text'],re.I):
                return version
        except (OSError,ValueError,KeyError,EOFError,IndexError) as e:
            last=type(e).__name__+' '+str(getattr(e,'code',getattr(e,'errno','')))
            if bedrock and 'Server started' in logs['text']:
                attempts+=1
                if attempts==4:
                    name='sysactyl-n-'+s['key']
                    print('Diagnostic initial status',last,flush=True)
                    print('Diagnostic mapping',run('docker','port',name).strip().replace('\n',', '),flush=True)
                    settings=base64.b64decode(call(s,'read',path='server.properties')['data']).decode()
                    print('Diagnostic properties',[x[:90] for x in settings.splitlines() if x.startswith(('transport=','server-port','server-udp-ports=','enable-lan-visibility='))],flush=True)
                    print('Diagnostic startup',[x[:165] for x in logs['text'].splitlines() if re.search('listening|nethernet|ipv[46]|bind|port:|signaling|networking',x,re.I) and len(x)<220 and not re.search('token|key|id:|https?://',x,re.I)][-10:],flush=True)
                    for proto in ['tcp','tcp6','udp','udp6']:
                        rows=sp.run(['docker','exec',name,'cat','/proc/net/'+proto],capture_output=True,text=True)
                        print('Diagnostic sockets',proto,[x.split()[1].split(':')[-1] for x in rows.stdout.splitlines()[1:] if len(x.split())>=4 and x.split()[3] in ('0A','07')][:16],flush=True)
                if attempts>=12:
                    break
    raise RuntimeError('No ready message and status packet: '+last)

def upload(s,result):
    sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tools'))
    from minecraft_build import resolve
    with tempfile.TemporaryDirectory() as td:
        key=td+'/key'
        file,label,digest=resolve(s['kit'],td)
        check(file.name==s['entry'],'Upload entry mismatch')
        result.update(upload=label,sha256=digest)
        print('BUILD',label,digest,flush=True)
        file=str(file)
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

def configure_client_lab(s,testing):
    check(s['ip']=='127.0.0.1' and s['restart'] is False and os.environ.get('RUNNER_ENVIRONMENT')=='github-hosted','Isolated runner required')
    path='server.properties'
    current=call(s,'read',path=path)
    lines=base64.b64decode(current['data']).decode('latin-1').splitlines()
    options={'online-mode':str(not testing).lower(),'enforce-secure-profile':str(not testing).lower(),
             'view-distance':'4','simulation-distance':'4','spawn-protection':'0','enable-rcon':'false','max-players':'4'}
    if s.get('kit')=='leaf' and testing:
        options.update({'max-players':'10','difficulty':'peaceful','level-type':'minecraft:flat'})
    content=[x for x in lines if x.split('=')[0] not in options]
    content.extend(f'{k}={v}' for k,v in options.items())
    call(s,'write',path=path,hash=current['hash'],data=base64.b64encode(('\n'.join(content)+'\n').encode('latin-1')).decode())

def player(s):
    check(s['ip']=='127.0.0.1','Local test only')
    name='SxTest'+str(s['port'])
    with tempfile.TemporaryDirectory() as folder:
        mark=Path(folder)/'spawn'
        with sp.Popen(['node','.github/play-client.cjs',str(s['port']),name,str(mark)],
                      stdout=sp.PIPE,stderr=sp.STDOUT,text=True,env={k:os.environ[k] for k in ('PATH','NODE_PATH','RUNNER_ENVIRONMENT')}) as client:
            try:
                for i in range(85):
                    if client.poll() is not None or mark.exists():
                        break
                    time.sleep(1)
                if not mark.exists():
                    if client.poll() is None:client.kill()
                    raise RuntimeError('Play session '+str(client.wait())+' '+client.stdout.read()[:110])
                print('SPAWN',mark.read_text(),flush=True)
                online=False
                for i in range(8):
                    if status(s,True).get('online')==1:
                        online=True
                        break
                    time.sleep(1)
                check(online,'No player in status')
                call(s,'command',line='list')
                for i in range(8):
                    time.sleep(1)
                    lines=call(s,'logs')['text'].splitlines()
                    if any(name in x and re.search(r'players|1\s*/|online|connected',x,re.I) for x in lines):
                        break
                else:
                    print('Diagnostic client list',[x[-166:] for x in lines if 'SxTest' in x or 'online:' in x][-5:],flush=True)
                    raise RuntimeError('Player missing from list')
                Path(str(mark)+'.seen').touch()
                check(client.wait(timeout=10)==0,'Client disconnect failed')
                for i in range(12):
                    if status(s,True).get('online')==0:
                        return {**json.loads(mark.read_text()),'list':True,'online':1,'afterQuit':0}
                    time.sleep(1)
                raise RuntimeError('Server still reports client after exit')
            finally:
                if client.poll() is None:client.kill()

def group_session(s):
    check(s['kit']=='leaf' and s['ip']=='127.0.0.1' and s['port']==29029,'Isolated Leaf test only')
    clients=[]
    with tempfile.TemporaryDirectory() as folder:
        try:
            for i in range(8):
                mark=Path(folder)/str(i)
                p=sp.Popen(['node','.github/play-client.cjs',str(s['port']),'SxTest80'+str(i),str(mark),'group'],
                           env={k:os.environ[k] for k in ('PATH','NODE_PATH','RUNNER_ENVIRONMENT')})
                clients.append((p,mark))
                time.sleep(5)
            for i in range(30):
                if all(mark.exists() for p,mark in clients) and status(s,True)['online']==8:
                    break
                check(all(p.poll() is None for p,mark in clients),'A group client exited before spawn')
                time.sleep(1)
            else:
                raise RuntimeError('Eight players did not enter the world')
            print('Eight clients spawned. Sampling the game and worker for two minutes.',flush=True)
            start=time.monotonic()
            samples=[]
            for i in range(9):
                time.sleep(max(0,start+15*i-time.monotonic()))
                check(all(p.poll() is None for p,mark in clients),'A group client disconnected')
                check(status(s,True)['online']==8,'Group size changed')
                metrics=call(s,'metrics')
                check(metrics['status']=='running' and metrics['ram']>0,'Game stopped')
                samples.append(metrics['ram']//1048576)
            duration=round(time.monotonic()-start)
            for p,mark in clients:
                Path(str(mark)+'.seen').touch()
            for p,mark in clients:
                check(p.wait(timeout=12)==0,'Group disconnect failed')
            for i in range(12):
                if status(s,True)['online']==0:
                    return dict(clients=8,seconds=duration,samples=len(samples),maxObservedMiB=max(samples),afterQuit=0)
                time.sleep(1)
            raise RuntimeError('Players still shown after exit')
        finally:
            for p,mark in clients:
                if p.poll() is None:
                    p.kill()
                p.wait()

def test(t,kit):
    k=t['kit']
    s={p:t[p] for p in ('runtime','entry','inside','version','cpu')}
    s.update(key=secrets.token_hex(16),eula=True,guarded=True,mbps=100,ip='127.0.0.1',port=29000+t['id'],
             ram=max(kit.get('ram',2),4),disk=max(kit.get('disk',2),5),restart=False)
    if kit:
        s.update(kit=k,extra=[])
        if k=='bedrock':
            s['nethernet']=True
    result=dict(profile=k,passed=False,stage='deploy')
    try:
        call(s,'deploy')
        config=json.loads(run('docker','inspect','--format','{{json .Config}}','sysactyl-n-'+s['key']))
        print('INPUT',config['OpenStdin'],config['StdinOnce'],flush=True)
        check(config['OpenStdin'] and not config['StdinOnce'],'Console configured for a single command')
        if kit and not kit.get('auto'):
            result['stage']='SFTP upload'
            upload(s,result)
            configure_client_lab(s,True)
            call(s,'start')
        result['stage']='startup'
        result['version']=ready(s,True)
        if k=='bedrock':
            line=re.search(r'Version: ([0-9.]+)',call(s,'logs')['text'])
            check(line,'No Bedrock server version')
            result['build']=line.group(1)
            properties=base64.b64decode(call(s,'read',path='server.properties')['data']).decode()
            check('transport=nethernet' in properties.lower(),'Missing NetherNet setting')
            check('server-udp-ports=127.0.0.1:'+str(s['port'])+':19132' in properties,'Missing UDP advertisement')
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
        if 'upload' in result:
            result['stage']='play client'
            result['play']=player(s)
            print('PLAY',k,result['play'],flush=True)
            if k=='leaf':
                result['stage']='concurrent play'
                time.sleep(6)
                result['group']=group_session(s)
                print('GROUP',result['group'],flush=True)
            call(s,'stop')
            if k=='craftbukkit':
                result['stage']='player save'
                check(call(s,'read',path='world/level.dat')['data'],'No world after first stop')
                entries=call(s,'list',path='world/playerdata')['items']
                check(any(x['name'].endswith('.dat') for x in entries),'No saved player data')
                result['playerSave']=True
            configure_client_lab(s,False)
            result['stage']='online restart'
            call(s,'start')
        else:
            result['stage']='restart'
            call(s,'restart')
        check(ready(s)==result['version'],'Version changed after restart')
        if 'upload' in result:
            props=base64.b64decode(call(s,'read',path='server.properties')['data'])
            check(b'online-mode=true' in props,'Server did not return to online mode')
            result['onlineRestart']=True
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
            lines=[x for x in logs if re.search('error|fail|denied|read-only|exception|starting|Done |players|version|started|SxTest',x,re.I)
                   and not re.search(r'pass(word)?|credentials|secret|token|https?://|private key',x,re.I)]
            print('Diagnostic',k,[x[-190:] for x in lines[-10:]],flush=True)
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
