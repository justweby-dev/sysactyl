"""Offline conversion on a dedicated host. Source volumes are only mounted read-only."""
import fcntl
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import tempfile

import agent
import isolation as host


def require(condition, reason):
    if not condition:
        raise SystemExit(reason)


def helper(action,destination,source=None,payload=None):
    kind='bind' if destination.startswith('/') else 'volume'
    args=['docker','run','--rm','-i','--network=none','--cap-drop=ALL','--read-only',
          '--memory=640m','--pids-limit=32','--security-opt=no-new-privileges','--user=1000:1000',
          '--mount',f'type={kind},src={destination},dst=/new']
    if source:
        args.extend(['--mount',f'type=volume,src={source},dst=/old,readonly,volume-nocopy'])
    args.extend(['--entrypoint','python3',agent.IMAGE,'-I','-B','/opt/sysactyl/migration_data.py',action])
    return subprocess.run(args,input=json.dumps(payload),stdout=subprocess.PIPE,
                          text=True,check=True,timeout=12*3600).stdout


def verify_offline():
    for name in ('app','daemon'):
        require(not agent.docker('ps','-q','--filter','label=com.docker.compose.project=sysactyl',
                                 '--filter','label=com.docker.compose.service='+name).strip(),
                'Stop the original panel and daemon first.')
    require(not agent.docker('ps','-q','--filter','label='+agent.TAG).strip(),
            'Stop games and close SFTP sessions first.')


def check_volume(name):
    volume=json.loads(agent.docker('volume','inspect',name))[0]
    require(volume['Driver']=='local' and not volume.get('Options'),'Use a standard local Docker volume.')
    require(not agent.docker('ps','-q','--filter','volume='+name).strip(),'Source volume still in use.')
    return volume.get('Labels') or {}


def migrate():
    require(os.geteuid()==0 and not agent.PROTECTED,'Run the migration from manage.sh.')
    require(not (host.ROOT/'listener.json').exists(),'A worker cannot migrate a panel.')
    cfg=Path('.env')
    require(cfg.is_file() and not cfg.is_symlink(),'Missing private configuration')
    original=cfg.read_bytes()
    old='COMPOSE_FILE=compose.yaml:compose.native.yaml'
    config=original.decode('utf-8')
    require(config.splitlines().count(old)==1 and not re.search(r'^(SYSACTYL_DATA_VOLUME|COMPOSE_PROJECT_NAME)=',config,re.M),
            'Expected a stock 0.6 layout. Use manual migration for custom volumes.')
    verify_offline()
    labels=check_volume('sysactyl_app_data')
    require(labels.get('com.docker.compose.project')=='sysactyl' and labels.get('com.docker.compose.volume')=='app_data',
            'Could not identify the previous panel volume')
    migration=secrets.token_hex(8)
    dest='sysactyl_protected_'+migration
    record=host.ROOT/('migration-'+migration)
    record.mkdir(mode=0o700)
    print('Migration record and old environment:',record,flush=True)
    (record/'original.env').write_bytes(original)
    require(not agent.docker('volume','inspect',dest,missing=True),'Destination exists')
    agent.docker('volume','create','--label','com.docker.compose.project=sysactyl','--label',
                 'com.docker.compose.volume=app_data','--label','sysactyl.migration='+migration,dest)
    helper('copy',dest,'sysactyl_app_data')
    plan=json.loads(helper('plan',dest))
    mappings={}
    for sid,spec in plan.items():
        name=agent.validate(spec)
        container=agent.inspect('container',name,spec['key'])
        require(container and not container['State']['Running'] and not container['State']['Restarting']
                and json.loads(container['Config']['Labels'][agent.TAG+'.spec'])==spec,
                'Container mismatch for server '+sid)
        for kind in ('data','backup'):
            require(check_volume(name+'-'+kind).get(agent.TAG)==spec['key'],'Volume mismatch for server '+sid)
        key=secrets.token_hex(16)
        require(not (host.POOL/key).exists(),'Destination already exists')
        mappings[sid]=key
    expected={agent.PREFIX+s['key']+'-'+kind for s in plan.values() for kind in ('data','backup')}
    require(expected==set(agent.docker('volume','ls','-q','--filter','label='+agent.TAG).splitlines()),
            'Check unmatched legacy volumes. Use a separate VPS for non-standard layouts.')
    require(host.space()>=sum(s['disk']*2*host.GIB for s in plan.values()),'Insufficient space for protected volumes')
    (record/'destinations.json').write_text(json.dumps({'volume':dest,'servers':mappings},indent=2))
    host.initialize()
    for sid,spec in plan.items():
        print('Copying and verifying data and snapshots for server',sid,flush=True)
        new={**spec,'key':mappings[sid],'mbps':100}
        host.setup(new,create=True)
        for kind in ('data','backup'):
            helper('copy',host.source(new,kind),agent.PREFIX+spec['key']+'-'+kind)
    verify_offline()
    helper('commit',dest,payload={'expected':plan,'mapping':mappings})
    require(cfg.read_bytes()==original,'Configuration changed during migration')
    config=config.replace(old,'COMPOSE_FILE=compose.yaml:compose.host.yaml')+'\nSYSACTYL_DATA_VOLUME='+dest+'\n'
    if not re.search(r'^SYSACTYL_MFA_KEY=',config,re.M):
        config+='SYSACTYL_MFA_KEY='+secrets.token_hex(32)+'\n'
    with tempfile.NamedTemporaryFile(mode='w',dir='.',prefix='.env.',delete=False) as f:
        f.write(config)
        f.flush()
        os.fsync(f.fileno())
    os.replace(f.name,cfg)
    host.sync_dir(Path('.'))
    print('Storage converted. Original volumes are retained. Check the queue and start each verified server manually.')


if __name__=='__main__':
    os.umask(0o077)
    with open('/run/sysactyl-migration.lock','a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        migrate()
