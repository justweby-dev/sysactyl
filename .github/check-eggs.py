"""Exercise the installed catalog on a disposable Docker host. No customer binaries or license acceptance."""
import concurrent.futures
import contextlib
import json
import os
from pathlib import Path
import secrets
import shutil
import socket
import subprocess as sp
import sys
import tempfile
import time
import urllib.request

sys.path.insert(0, str(Path('native').resolve()))
import agent
import disk

def call(*args, timeout=90):
    p = sp.run(args, capture_output=True, text=True, timeout=timeout)
    if p.returncode:
        raise RuntimeError(args[0]+' '+str(args[1])+': '+p.stderr[-450:].strip())
    return p.stdout.strip()

def docker(*args, **kwargs):
    return call('docker',*args,**kwargs)

def spec(t):
    kit=agent.KITS.get(t['kit'],{})
    s={k:t[k] for k in ('runtime','entry','inside','version','cpu')}
    s.update(key=secrets.token_hex(16),ram=kit.get('ram',1),disk=kit.get('disk',1),
             port=28000+t['id']*8,ip='127.0.0.1')
    if kit:
        s.update(kit=t['kit'],extra=[s['port']+i for i in range(1,len(kit['ports']))])
    if kit.get('eula') or t['runtime']=='paper':
        try:
            agent.validate(s)
        except agent.Problem:
            pass
        else:
            raise AssertionError('Missing license gate')
        s['consent_only']=True
    else:
        agent.validate(s)
    image=kit['image'] if kit else agent.RUNTIMES[s['runtime']][0]
    return s,kit,image

def prepare(root,s,kit,config):
    entry=root/s['entry']
    entry.parent.mkdir(parents=True,exist_ok=True)
    if s['runtime'] in ['node','python'] or s.get('kit') in ['static','mumble']:
        disk.ROOT=root
        disk.seed(s)
        # Hand the test seed to the container UID even when the runner uses a different UID.
        for item in root.rglob('*'):
            item.chmod(0o755 if item.is_dir() else 0o644)
        return 'voice' if s.get('kit')=='mumble' else 'starter'
    if s.get('kit') in ['php83','php84']:
        entry.write_text('<?php echo "Server online";')
        return 'php'
    shutil.copy2(build/'probe',root/'probe')
    config['Env'].append('SX_TRANSPORTS='+','.join(kit.get('ports',['tcp'])))
    if not kit or kit['cmd'][:1]==['java']:
        shutil.copy2(build/'probe.jar',entry)
        return 'java'
    if kit['cmd'][:1] in [['node'],['bun']]:
        entry.write_text('require("child_process").spawn("/data/probe",[],{stdio:"inherit"})')
        return 'script'
    if kit['cmd'][:1]==['python3']:
        entry.write_text('import os; os.execl("/data/probe","probe")')
        return 'script'
    assert kit['cmd'], 'No approved entrypoint'
    if s['kit']=='luanti':
        # Minimal, self-authored game for an actual headless engine launch.
        for base in ('.minetest','.luanti'):
            game=root/base/'games'/'minetest'
            (game/'mods'/'heartbeat').mkdir(parents=True)
            (root/base).chmod(0o777)
            (game/'game.conf').write_text('name = Sysactyl test game\n')
            (game/'mods'/'heartbeat'/'init.lua').write_text('minetest.log("action", "SYS-ACTIVE")')
        (root/'minetest.conf').write_text('server_announce = false\n')
        return 'luanti'
    # Keep the production entrypoint path and argument list, using an explicit test binary.
    target=root/kit['cmd'][0].removeprefix('/data/').removeprefix('./')
    assert root in target.resolve().parents
    target.parent.mkdir(parents=True,exist_ok=True)
    shutil.copy2(build/'probe',target)
    return 'binary'

def check_ports(kind,s,kit):
    if kind in ('starter','php'):
        with urllib.request.urlopen('http://127.0.0.1:'+str(s['port'])+'/',timeout=2) as r:
            assert b'Server online' in r.read()
        return
    for i,proto in enumerate(kit.get('ports',['tcp'])):
        dest=('127.0.0.1',s['port']+i)
        if proto in ('tcp','both'):
            with socket.create_connection(dest,timeout=2) as c:
                if kind!='voice':
                    assert c.recv(32)==b'sx-test'
        if proto in ('udp','both'):
            with socket.socket(socket.AF_INET,socket.SOCK_DGRAM) as c:
                c.settimeout(1)
                c.connect(dest)
                c.send(bytes(12) if kind=='voice' else b'check')
                response=c.recv(128)
                assert len(response)>=24 if kind=='voice' else response==b'sx-test'

def logs(name):
    p=sp.run(['docker','logs','--tail','30',name],capture_output=True,text=True)
    return p.stdout+p.stderr

def run(t,s,kit,image,result):
    name='sx-check-'+s['key']
    root=build/str(t['id'])
    root.mkdir()
    root.chmod(0o777)
    config=agent.container_config(name,s,image)
    config['HostConfig']['Mounts']=[dict(Type='bind',Source=str(root),Target='/data',BindOptions={'Propagation':'rprivate'})]
    kind=prepare(root,s,kit,config)
    result['coverage']=kind
    assert not any(a.startswith('EULA=') for a in config['Env'])
    docker('network','create','--opt','com.docker.network.bridge.enable_icc=false',name)
    try:
        agent.create_stopped(name,config)
        c=json.loads(docker('inspect',name))[0]
        agent.verify_policy(name,s,c,str(root))
        h=c['HostConfig']
        assert c['Config']['User']=='1000:1000' and h['ReadonlyRootfs'] and h['CapDrop']==['ALL']
        assert 'no-new-privileges:true' in h['SecurityOpt'] and h['PidsLimit']==256
        assert h['Memory']==s['ram']*1024**3 == h['MemorySwap'] and h['NanoCpus']==10**9
        assert [m['Destination'] for m in c['Mounts'] if m['RW'] and m['Type']!='tmpfs']==['/data'],str([m['Destination'] for m in c['Mounts']])
        docker('start',name)
        for attempt in range(26):
            time.sleep(.3)
            if docker('inspect','-f','{{.State.Running}}',name)!='true':
                raise RuntimeError('Process exited: '+logs(name)[-400:])
            if kind=='luanti':
                if 'SYS-ACTIVE' in logs(name) and (':%04X ' % s['port']) in docker('exec',name,'cat','/proc/net/udp','/proc/net/udp6'):
                    return
                continue
            try:
                check_ports(kind,s,kit)
                return
            except (OSError,AssertionError) as err:
                if attempt==25:
                    raise RuntimeError('No protocol response: '+str(err))
        raise RuntimeError('No game readiness signal '+logs(name)[-360:])
    finally:
        sp.run(['docker','rm','-f','-v',name],capture_output=True)
        docker('network','rm',name)

def pull(image):
    try:
        docker('pull',image,timeout=300)
        return agent.checked_image(docker('image','inspect',image))
    except Exception as err:
        return 'FAILED '+str(err)

@contextlib.contextmanager
def fixtures():
    # Runner UID and mandatory container UID can differ. The VM is destroyed after every shard.
    directory=Path(tempfile.mkdtemp(prefix='sx-fixtures-'))
    try:
        yield directory
    finally:
        shutil.rmtree(directory,ignore_errors=True)

if __name__=='__main__':
    profiles=json.loads(call('node','.github/profiles.mjs'))
    specs=[(t,*spec(t)) for t in profiles]
    images=sorted(set(x[3] for x in specs))
    if '--list' in sys.argv:
        print(len(profiles),'profiles',len(images),'images')
        sys.exit()
    shard=int(sys.argv[1])
    images=images[shard::4]
    assert 0<=shard<4 and images
    approved=sorted({image for t,s,kit,image in specs if image in images and not s.get('consent_only')})
    with concurrent.futures.ThreadPoolExecutor(3) as workers:
        pulled=dict(zip(approved,workers.map(pull,approved)))
    results=[]
    with fixtures() as build:
        call('gcc','-static','-Wall','-O2','.github/probe.c','-o',build/'probe')
        call('javac','--release','8','-d',build,'.github/Probe.java')
        call('jar','cfe',build/'probe.jar','Probe','-C',build,'Probe.class')
        for t,s,kit,image in specs:
            if image not in images:
                continue
            result=dict(id=t['id'],name=t['name'],image=image,passed=False)
            results.append(result)
            try:
                if s.get('consent_only'):
                    result.update(coverage='consent-only',passed=True)
                    print('RESULT',json.dumps(result),flush=True)
                    continue
                if pulled[image].startswith('FAILED'):
                    raise RuntimeError(pulled[image])
                result['imageId']=pulled[image]
                run(t,s,kit,image,result)
                result['passed']=True
            except Exception as err:
                result['error']=type(err).__name__+' '+str(err)
            print('RESULT',json.dumps(result),flush=True)
    Path(f'eggs-{shard}.json').write_text(json.dumps(results,indent=2))
    passed=sum(r['passed'] for r in results)
    print(f'PASSED {passed}/{len(results)} profile checks in shard {shard}')
    sys.exit(int(passed!=len(results)))
