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
from pathlib import Path
import time

PROTECTED = os.environ.get('SYSACTYL_HOST_GUARD') == '1'
if PROTECTED:
    import isolation as host
    HostFault = host.Fault
else:
    HostFault = type('HostFault',(Exception,),{})

IMAGE = 'sysactyl-native:local'
PREFIX = 'sysactyl-n-'
TAG = 'lol.swyve.sysactyl'
SOCKET = str(host.IPC/'control.sock') if PROTECTED else '/run/sysactyl/control.sock'
ENGINE = '/var/run/docker.sock'
RUNTIMES = {
    'node': ('node:24-bookworm-slim', 'js'),
    'python': ('python:3.12-slim-bookworm', 'py'),
    'jar': ('eclipse-temurin:21-jre', 'jar'),
    'paper': ('eclipse-temurin:21-jre', 'jar'),
}
KITS = json.loads(Path(__file__).with_name('catalog.json').read_text())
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
    check((s.get('guarded') is True)==PROTECTED,'Deployment storage profile mismatch. Check the original node.')
    if s.get('runtime')=='kit':
        kit=KITS.get(s.get('kit'))
        check(kit and s['entry']==kit['entry'] and s['inside']==kit['inside'],'Invalid egg definition')
        # A changed catalog floor must never prevent an owner from stopping,
        # backing up, or deleting an existing lower-capacity deployment.
        if kit.get('eula') and not kit.get('auto'):
            check(s['ram']>=(1 if s['kit']=='sponge' else 2) and s['disk']>=1)
        else:
            check(s['ram']>=kit['ram'] and s['disk']>=kit['disk'])
        check(not kit.get('eula') or s.get('eula') is True,'Confirm the Minecraft EULA first')
        check(s.get('extra')==[s['port']+i for i in range(1,len(kit['ports']))])
    else:
        check(s.get('runtime') in RUNTIMES and 'kit' not in s and 'extra' not in s)
        ext = RUNTIMES[s['runtime']][1]
        check(re.fullmatch(r'[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,58}\.' + ext, s['entry']))
    check(type(s.get('mbps',100)) is int and 1<=s.get('mbps',100)<=10000)
    if s['runtime'] == 'paper':
        check(s['entry']=='server.jar' and s.get('eula') is True and re.fullmatch(r'1\.21\.[0-9]{1,2}',s.get('version','')))
    for key,low,high in [('ram',1,512),('disk',1,8192),('cpu',10,6400),('port',1024,65535),('inside',1024,65535)]:
        check(type(s.get(key)) is int and low <= s[key] <= high)
    for port in [s['port'],*s.get('extra',[])]:
        check(type(port) is int and 1024<=port<=65535 and port not in (2022,3030,2375,2376,8080,9443))
    check(str(ipaddress.IPv4Address(s['ip'])) == s['ip'])
    if 'advertise' in s:
        check(s.get('kit')=='bedrock' and s.get('nethernet') is True and isinstance(s['advertise'],str))
        address=ipaddress.IPv4Address(s['advertise'])
        check(not address.is_unspecified and not address.is_multicast,'Choose a reachable IPv4 address for Bedrock.')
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


def mount(name,s,kind,path):
    if PROTECTED:
        return 'type=bind,src='+host.source(s,kind)+',dst='+path+',bind-propagation=rprivate'
    return f'type=volume,src={name}-{kind},dst={path}'


def network_options(s):
    return ['--dns=1.1.1.1','--dns=1.0.0.1'] if PROTECTED else []


def verify_network(name,s):
    if PROTECTED:
        net=inspect('network',name,s['key'])
        check(net and net['Driver']=='bridge' and net['Options'].get('com.docker.network.bridge.name')==host.bridge(s)
              and net['Options'].get('com.docker.network.bridge.enable_icc')=='false','Tenant network policy mismatch.')
        host.firewall()


def disk(name, s, op, a=None):
    if PROTECTED and op=='disk':
        used,free=host.usage(s)
        return {'disk':used,'free':free}
    opts = ['run','--rm','-i',*SECURE,'--user=1000:1000','--pids-limit=48',
            '--cpus=1','--memory=640m','--network=' + ('bridge' if op=='seed' and s['runtime']=='paper' else 'none'),
            '--mount',mount(name,s,'data','/data')]
    if op in ('backup','restore','backups','dropBackup','seed'):
        opts += ['--mount',mount(name,s,'backup','/backup')]
    opts += ['--entrypoint','python3',IMAGE,'/opt/sysactyl/disk.py']
    status = json.loads(docker(*opts, data=json.dumps([op, a or {}, s]).encode(), timeout=570))
    check('error' not in status, status.get('error'))
    return status


def launch(s):
    kit=KITS.get(s.get('kit'),{})
    args={'port':s['port'],'heap':s['ram']*768}
    args.update({'extra'+str(i):v for i,v in enumerate(s.get('extra',[]),1)})
    if s.get('kit')=='bedrock':
        if s.get('nethernet') is True:
            # The shared UDP gameplay port and TCP signaling port use the same allocation.
            ip=ipaddress.IPv4Address(s.get('advertise',s['ip']))
            args['advertise']=str(ip) if ip.is_global or ip.is_loopback or 'advertise' in s else '<public_ipv4>'
        else:
            # Existing UDP-only deployments retain their recorded port layout until migrated.
            env={k:v for k,v in kit['env'].items() if k!='SERVER_UDP_PORTS'}
            kit=dict(kit,ports=['udp'],env=dict(env,TRANSPORT='raknet'))
    flags=[]
    inside=s['port'] if kit.get('dynamic') else s['inside']
    for i,proto in enumerate(kit.get('ports',['tcp'])):
        dst=inside+i
        for mode in (['tcp','udp'] if proto=='both' else [proto]):
            flags+=['--publish',f"{s['ip']}:{s['port']+i}:{dst}/{mode}"]
    for key,value in kit.get('env',{}).items():
        flags+=['--env',key+'='+value.format(**args)]
    if kit:
        argv=[word.format(**args) for word in kit['cmd']]
        if argv:
            flags+=['--entrypoint',argv.pop(0)]
    elif s['runtime']=='node':
        argv=['node','--',s['entry']]
    elif s['runtime']=='python':
        argv=['python3','-u',s['entry']]
    else:
        argv=['java','-Xms128M',f"-Xmx{args['heap']}M",'-jar',s['entry'],'nogui']
    if s.get('kit') in ('sponge','folia','leaf','pufferfish','mohist','arclight','craftbukkit'):
        # Keep /tmp non-executable. Extract the Java runtime's native libraries on the
        # same quota-controlled data volume that already runs tenant programs.
        flags+=['--env','JAVA_TOOL_OPTIONS=-Djna.tmpdir=/data']
    return inside,flags,argv


def container_config(name,s,image):
    # The CLI's interactive create selects StdinOnce. The Engine API lets us
    # retain stdin across attaches and inspect the sandbox before first boot.
    inside,flags,command=launch(s)
    env={'HOME':'/data','PORT':str(inside),'SERVER_PORT':str(inside)}
    bindings={}
    config={'Image':image,'OpenStdin':True,'StdinOnce':False,'AttachStdin':False,
            'User':'1000:1000','WorkingDir':'/data','StopTimeout':35,
            'Labels':{TAG:s['key'],TAG+'.spec':json.dumps(s,sort_keys=True)}}
    if command:
        config['Cmd']=command
    for option,value in zip(flags[::2],flags[1::2],strict=True):
        if option=='--publish':
            ip,port,dst=value.split(':')
            bindings[dst]=[dict(HostIp=ip,HostPort=port)]
        elif option=='--env':
            key,value=value.split('=',1)
            env[key]=value
        elif option=='--entrypoint':
            config['Entrypoint']=[value]
        else:
            raise Problem('Unrecognized launch option')
    restart={'Name':'no'}
    if s.get('restart') is True:
        restart={'Name':'on-failure','MaximumRetryCount':5} if PROTECTED else {'Name':'unless-stopped'}
    storage={'Type':'volume','Source':name+'-data','Target':'/data'}
    if PROTECTED:
        storage={'Type':'bind','Source':host.source(s,'data'),'Target':'/data','BindOptions':{'Propagation':'rprivate'}}
    h={'Init':True,'NetworkMode':name,'RestartPolicy':restart,'ReadonlyRootfs':True,
       'SecurityOpt':['no-new-privileges:true'],'CapDrop':['ALL'],'Mounts':[storage],
       'Tmpfs':{'/tmp':'rw,nosuid,nodev,size=128m,mode=1777'},'PortBindings':bindings,
       'LogConfig':{'Type':'local','Config':{'max-size':'8m','max-file':'2'}},
       'PidsLimit':256,'Memory':s['ram']*1024**3,'MemorySwap':s['ram']*1024**3,
       'NanoCpus':s['cpu']*10**7}
    if PROTECTED:
        h['Dns']=['1.1.1.1','1.0.0.1']
        if (host.ROOT/'require-runsc').exists():
            h['Runtime']='runsc'
    config.update(HostConfig=h,ExposedPorts={dst:{} for dst in bindings},Env=[k+'='+v for k,v in env.items()])
    return config


def create_stopped(name,config):
    check(re.fullmatch(r'(sysactyl-n|sx-check)-[0-9a-f]{32}',name),'Invalid deployment name')
    engine=Engine('localhost')
    try:
        engine.request('POST','/containers/create?name='+name,body=json.dumps(config).encode(),
                       headers={'Content-Type':'application/json'})
        reply=engine.getresponse()
        payload=json.loads(reply.read(65536))
        if reply.status!=201:
            # Do not echo daemon data, mount paths or environment values.
            raise Problem('Container creation failed. Inspect the Docker service. HTTP '+str(reply.status))
        check(re.fullmatch('[a-f0-9]{64}',payload.get('Id','')),'Missing container identity')
        return payload['Id']
    finally:
        engine.close()


def checked_image(raw):
    """Resolve the local image once and refuse unmetered anonymous volumes."""
    image=json.loads(raw)[0]
    check(re.fullmatch(r'sha256:[0-9a-f]{64}',image['Id']),'Cannot identify the selected runtime.')
    check(set(image['Config'].get('Volumes') or {}) <= {'/data'},
          'This runtime declares additional storage. Choose a single-volume image.')
    return image['Id']


def verify_policy(name,s,c,bind_path):
    """Fail closed before a tenant starts. Cleanup and stop remain available."""
    msg='Tenant isolation settings changed. Inspect this deployment before starting it.'
    check(c,msg)
    h=c['HostConfig']
    opts=set(h.get('SecurityOpt') or [])
    check(not h.get('Privileged') and not h.get('CapAdd') and not h.get('Devices') and
          not h.get('DeviceRequests') and not h.get('DeviceCgroupRules') and
          set(h.get('CapDrop') or [])=={'ALL'} and h['ReadonlyRootfs'] and
          opts in ({'no-new-privileges'},{'no-new-privileges:true'}) and
          h['NetworkMode']==name and h.get('PidMode','') in ('','private') and
          h.get('IpcMode','') in ('','private','shareable') and not h.get('PublishAllPorts') and
          c['Config']['User']=='1000:1000' and c['Config']['WorkingDir']=='/data',msg)
    tmpfs=set((h.get('Tmpfs') or {}).get('/tmp','').split(','))
    logs=h.get('LogConfig',{})
    check({'nosuid','nodev','size=128m'}<=tmpfs and logs.get('Type')=='local' and
          logs.get('Config',{}).get('max-size')=='8m' and logs['Config'].get('max-file')=='2',msg)
    if PROTECTED:
        check((h.get('RestartPolicy') or {}).get('Name') in ('no','on-failure'),msg)
    check(h['Memory']==h['MemorySwap']==s['ram']*1024**3 and h['NanoCpus']==s['cpu']*10**7
          and h['PidsLimit']==256 and set(h.get('Tmpfs') or {})=={'/tmp'},msg)
    paths=[m for m in c['Mounts'] if m.get('Type')!='tmpfs']
    check(len(paths)==1 and paths[0]['Destination']=='/data' and paths[0]['RW'],msg)
    m=paths[0]
    if bind_path:
        check(m['Type']=='bind' and m['Source']==bind_path and m['Propagation']=='rprivate',msg)
    else:
        check(m['Type']=='volume' and m['Name']==name+'-data' and m['Driver']=='local',msg)
    _,flags,_=launch(s)
    expected={}
    for i,key in enumerate(flags):
        if key=='--publish':
            ip,port,destination=flags[i+1].split(':')
            expected[destination]=[{'HostIp':ip,'HostPort':port}]
    check(h['PortBindings']==expected,msg)
    if PROTECTED and (host.ROOT/'require-runsc').exists():
        check(h['Runtime']=='runsc','Sandbox required. Migrate this legacy container first.')


def verify_tenant(name,s,c):
    verify_policy(name,s,c,host.source(s,'data') if PROTECTED else None)


def create(name, s):
    key=s['key']
    prior=inspect('container',name,key)
    if prior:
        check(prior['Config']['Labels'][TAG+'.spec'] == json.dumps(s,sort_keys=True), 'Deployment settings changed')
        if PROTECTED and (host.ROOT/'require-runsc').exists():
            check(prior['HostConfig']['Runtime']=='runsc','This container requires a sandbox migration.')
        return prior
    if s['runtime']=='kit' and s.get('migrated') is not True:
        kit=KITS[s['kit']]
        check(s['ram']>=kit['ram'] and s['disk']>=kit['disk'],'Update the request to match the current egg minimums')
    image=KITS[s['kit']]['image'] if s['runtime']=='kit' else RUNTIMES[s['runtime']][0]
    raw=docker('image','inspect',image,missing=True)
    if raw is None:
        docker('pull', image, timeout=300)
        raw=docker('image','inspect',image)
    image=checked_image(raw)
    if PROTECTED:
        host.setup(s,create=s.get('migrated') is not True)
    else:
        for suffix in ('-data','-backup'):
            if not inspect('volume', name+suffix, key):
                docker('volume','create',*label(s),name+suffix)
                check(inspect('volume', name+suffix, key))
    if not inspect('network',name,key):
        bridge=['--opt','com.docker.network.bridge.name='+host.bridge(s)] if PROTECTED else []
        docker('network','create',*label(s),*bridge,'--opt','com.docker.network.bridge.enable_icc=false',name)
    verify_network(name,s)
    if not (PROTECTED and s.get('migrated') is True):
        disk(name,s,'seed')
    created=create_stopped(name,container_config(name,s,image))
    c=inspect('container',name,key)
    check(c and c['Id']==created and c['Config']['OpenStdin'] and not c['Config']['StdinOnce'],
          'Console requires persistent input')
    return c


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


def finish_world(c,s):
    # CraftBukkit may exit on TERM before its first level.dat is written.
    # Let its own stop command finish, then enforce the Docker power action.
    # Avoid a restart race on legacy hosts with an always-on restart policy.
    if s.get('kit')!='craftbukkit' or not c['State']['Running']:
        return
    if c['HostConfig']['RestartPolicy']['Name'] not in ('no','on-failure'):
        return
    with contextlib.suppress(Problem,OSError):
        send(c,'stop')
        docker('wait',c['Id'],timeout=20)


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
        verify_network(name,s)
        docker('run','-d','--name',side,*label(s),*SECURE,'--network',name,*network_options(s),
               '--memory=128m','--pids-limit=40','--cpus=0.5','--cap-add=SYS_CHROOT','--cap-add=SETUID',
               '--cap-add=SETGID','--cap-add=CHOWN','--cap-add=DAC_OVERRIDE',
               '--tmpfs','/run:rw,nosuid,nodev,size=8m,mode=755','--env','PLAYER_KEY='+' '.join(pub[:2]),
               '--mount',mount(name,s,'data','/jail/data'),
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
    if PROTECTED:
        host.destroy(s)
        return {'removed':True}
    for suffix in ('-data','-backup'):
        if inspect('volume',name+suffix,key):
            docker('volume','rm',name+suffix)
    return {'removed':True}


def operation(s,op,a):
    if op=='health':
        if PROTECTED:
            host.firewall()
        return {'version':docker('version','--format','{{.Server.Version}}').strip(),
                'protected':PROTECTED,'sandbox':bool(PROTECTED and (host.ROOT/'require-runsc').exists()),
                'reservable':host.space()//2 if PROTECTED else None}
    name=validate(s)
    with LOCKS[int(s['key'][:4],16)%len(LOCKS)]:
        c=inspect('container',name,s['key'])
        if op=='remove':
            return remove(name,s,c)
        if op=='deploy':
            if PROTECTED:
                host.firewall()
            c=create(name,s)
            if PROTECTED:
                host.setup(s)
                verify_network(name,s)
            verify_tenant(name,s,c)
            start_now=KITS[s['kit']].get('auto',False) if s['runtime']=='kit' else s['runtime']!='jar'
            if start_now and not s.get('migrated') and not c['State']['Running']:
                docker('start',c['Id'])
                if PROTECTED:
                    host.mark(s,True)
            return {'created':True}
        check(c, 'Managed container missing. Check the node.')
        check(c['Config']['Labels'][TAG+'.spec']==json.dumps(s,sort_keys=True), 'Container configuration mismatch')
        active=c['State']['Running']
        if PROTECTED and op not in ('stop','kill','sftpClose','logs','suspend'):
            host.firewall()
            host.setup(s)
        if op=='verify':
            check(PROTECTED,'Host verification requires a protected deployment.')
            verify_network(name,s)
            verify_tenant(name,s,c)
            return {'verified':True,'running':active,'consolePersistent':bool(c['Config'].get('OpenStdin') and not c['Config'].get('StdinOnce'))}
        if op=='traffic':
            check(PROTECTED,'Traffic limits require a protected host.')
            return host.traffic(s)
        if op=='suspend':
            transfer(name,s,'sftpClose',{})
            if PROTECTED:
                host.mark(s,False)
            if active or c['State'].get('Restarting'):
                docker('stop',c['Id'],timeout=60)
            return {'suspended':True}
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
            if PROTECTED:
                if op in ('stop','kill'):
                    host.mark(s,False)
                else:
                    verify_network(name,s)
            if op in ('start','restart'):
                verify_tenant(name,s,c)
                check(disk(name,s,'disk')['disk'] < s['disk']*1024**3,'Storage limit reached')
            if op=='restart' or active!=(op=='start'):
                if op in ('stop','restart'):
                    finish_world(c,s)
                docker(op,c['Id'],timeout=70)
            if PROTECTED and op in ('start','restart'):
                host.mark(s,True)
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


def validate_target(body,identifier):
    check(isinstance(body,dict) and isinstance(body.get('args',{}),dict) and isinstance(body.get('op'),str))
    server=body.get('server')
    if body['op']=='health':
        check(server is None and body.get('args',{}).get('worker')==identifier,'Check the paired worker ID.')
    else:
        check(isinstance(server,dict) and server.get('peer')==identifier,'Request belongs to a different node.')


class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):
        pass

    timeout=15

    def do_POST(self):
        self.close_connection=True
        try:
            lengths=self.headers.get_all('Content-Length',[])
            check(self.path=='/' and 'Transfer-Encoding' not in self.headers and
                  len(lengths)==1 and re.fullmatch('[1-9][0-9]{0,7}',lengths[0]) and int(lengths[0])<=MAX)
            check(SLOTS.acquire(timeout=2),'Node busy, try again')
            try:
                body=json.loads(self.rfile.read(int(lengths[0])))
                validate_target(body,getattr(self.server,'identifier',None))
                result=operation(body.get('server'),body.get('op'),body.get('args') or {})
            finally:
                SLOTS.release()
            payload=json.dumps(result).encode()
        except (Problem,HostFault) as e:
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
    capacity=threading.BoundedSemaphore(24)

    def process_request(self,request,address):
        if not self.capacity.acquire(blocking=False):
            self.shutdown_request(request)
            return
        try:
            super().process_request(request,address)
        except BaseException:
            self.capacity.release()
            raise

    def process_request_thread(self,request,address):
        try:
            super().process_request_thread(request,address)
        finally:
            self.capacity.release()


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


def protected_guard():
    # No restart-unless-stopped in this mode. Restore mounts and rules before any cold starts.
    pending=set()
    while True:
        try:
            host.firewall()
            break
        except Exception:
            print('Network policy unavailable. Keeping services stopped.',flush=True)
            time.sleep(5)
    try:
        pending.update(docker('ps','-a','--filter','label='+TAG,'--format','{{.Label "'+TAG+'"}}').splitlines())
    except Exception:
        print('Cannot list saved servers. Restart the node service.',flush=True)
    while True:
        try:
            host.firewall()
            for key in list(pending):
                if not re.fullmatch('[0-9a-f]{32}',key):
                    pending.discard(key)
                    continue
                try:
                    with LOCKS[int(key[:4],16)%len(LOCKS)]:
                        c=inspect('container',PREFIX+key,key)
                        if c:
                            spec=json.loads(c['Config']['Labels'][TAG+'.spec'])
                            if not spec.get('guarded'):
                                pending.discard(key)
                                continue
                            check(spec['key']==key and validate(spec))
                            host.setup(spec)
                            if host.wanted(spec) and not c['State']['Running']:
                                operation(spec,'start',{})
                        pending.discard(key)
                except Exception as e:
                    print('Recovery failed:',key[:8],type(e).__name__,flush=True)
        except Exception:
            print('Tenant firewall drift detected. Stopping managed workloads.',flush=True)
            with contextlib.suppress(Exception):
                ids=docker('ps','--filter','label='+TAG,'--format','{{.ID}}').split()
                if ids:
                    docker('stop','-t','1',*ids,timeout=30)
        time.sleep(5)


if __name__=='__main__':
    os.umask(0o077)
    if PROTECTED:
        host.initialize()
        import peers
        peers.listen(Handler)
    with contextlib.suppress(FileNotFoundError):
        os.unlink(SOCKET)
    os.umask(0o077)
    with Server(SOCKET,Handler) as service:
        os.chmod(SOCKET,0o600)
        os.chown(SOCKET,1000,1000)
        threading.Thread(target=protected_guard if PROTECTED else guard,daemon=True).start()
        service.serve_forever()
