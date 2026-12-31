"""Read-only checks against the local, protected Sysactyl deployment.

Use through manage.sh audit. Never print Docker's raw configuration or secrets.
"""
import gzip
import http.client
import json
import os
from pathlib import Path
import re
import sqlite3
import stat
import subprocess
import sys
import tempfile

def check(ok, message):
    if not ok:
        raise ValueError(message)

def service_policy(c):
    app=c['Config']
    host=c['HostConfig']
    check(c['State']['Running'] and app['User'] in ('node','1000','1000:1000'),'Panel user or service state changed')
    check(host['ReadonlyRootfs'] and not host['Privileged'] and not host.get('CapAdd')
          and set(host['CapDrop'])=={'ALL'} and not host.get('Devices')
          and not host.get('DeviceRequests') and not host.get('DeviceCgroupRules')
          and host['NetworkMode'] not in ('host','none') and host.get('PidMode')!='host'
          and host.get('IpcMode')!='host','Panel sandbox configuration changed')
    check(set(host.get('SecurityOpt') or []) in ({'no-new-privileges'},{'no-new-privileges:true'}),
          'Panel process privilege restrictions changed')
    check(0<host['PidsLimit']<=160 and 0<host['Memory']<=768*1024**2,
          'Panel memory or process bounds changed')
    log=host.get('LogConfig',{})
    check(log.get('Type')=='local' and log['Config'].get('max-size')=='8m'
          and log['Config'].get('max-file')=='3','Panel log rotation changed')
    check(host['PortBindings']=={'3030/tcp':[{'HostIp':'127.0.0.1','HostPort':'3030'}]}
          and not host['PublishAllPorts'],'Panel port must be bound locally')
    mounts={m['Destination']:m for m in c['Mounts']}
    check(len(c['Mounts'])==2 and set(mounts)=={'/app/data','/run/sysactyl'},
          'Unexpected panel mount. Review the protected Compose configuration')
    ipc=mounts['/run/sysactyl']
    data=mounts['/app/data']
    check(ipc['Type']=='bind' and ipc['Source']=='/var/lib/sysactyl-host/ipc'
          and not ipc['RW'] and data['Type']=='volume' and data['RW'],
          'Unexpected database or worker socket mount')
    return True

def backup_check(path):
    # Clear the private scratch directory on every exit, including a failed integrity check.
    with tempfile.TemporaryDirectory(prefix='sysactyl-audit-',dir='/var/backups/sysactyl') as td:
        target=Path(td)/'audit.sqlite'
        with gzip.open(path,'rb') as src,target.open('xb') as dst:
            while buf:=src.read(1024*1024):
                dst.write(buf)
        db=sqlite3.connect(target.as_uri()+'?mode=ro&immutable=1',uri=True)
        try:
            db.execute('PRAGMA trusted_schema=OFF')
            check(db.execute('PRAGMA integrity_check').fetchall()==[('ok',)],'Snapshot integrity check failed')
            check(db.execute('PRAGMA foreign_key_check').fetchone() is None,'Snapshot contains inconsistent references')
            check(db.execute("SELECT 1 FROM users WHERE active=1 AND role='Owner'").fetchone(),
                  'Latest snapshot has no active owner')
        finally:
            db.close()

def main():
    check(os.geteuid()==0,'Run through sudo bash manage.sh audit')
    os.umask(0o077)
    info=Path('.env').lstat()
    check(stat.S_ISREG(info.st_mode) and not info.st_mode&0o077 and info.st_nlink==1,
          'Protect .env with mode 600 and remove other links')
    domains=re.findall(r'^DOMAIN=([a-z0-9.-]+)$',Path('.env').read_text(),re.M)
    check(len(domains)==1,'Review the panel hostname')
    def cmd(*args):
        return subprocess.run(args,check=True,text=True,capture_output=True,timeout=20).stdout.strip()
    cid=cmd('docker','compose','ps','-q','app')
    check(re.fullmatch('[0-9a-f]{12,64}',cid),'Expected a single panel service')
    service_policy(json.loads(cmd('docker','inspect',cid))[0])
    print('  OK · Secret file permissions, panel user, mounts, network, limits and log rotation')
    connection=http.client.HTTPConnection('127.0.0.1',3030,timeout=8)
    try:
        connection.request('GET','/login',headers={'Host':domains[0]})
        res=connection.getresponse()
        check(res.status==200 and res.getheader('X-Frame-Options')=='DENY'
              and res.getheader('Cache-Control')=='no-store' and res.getheader('X-Content-Type-Options')=='nosniff'
              and res.getheader('Strict-Transport-Security')=='max-age=31536000'
              and "frame-ancestors 'none'" in res.getheader('Content-Security-Policy','')
              and "form-action 'self'" in res.getheader('Content-Security-Policy',''),
              'Review login response headers')
    finally:
        connection.close()
    print('  OK · Local login response and browser security headers')
    copies=[p for p in Path('/var/backups/sysactyl').glob('panel-*.sqlite.gz')
            if not p.is_symlink() and p.is_file()]
    check(copies,'Missing protected backup')
    backup_check(max(copies,key=lambda p:p.stat().st_mtime))
    print('  OK · Latest local backup opened separately and passed SQLite integrity and reference checks')
    print('  Scope · Local controls only. Verify off-site recovery, real sign-in, network filtering and capacity separately.')

if __name__=='__main__':
    try:
        main()
    except ValueError as error:
        print('  Audit stopped · '+str(error),file=sys.stderr)
        sys.exit(1)
    except Exception as error:
        print('  Audit stopped · '+type(error).__name__+'. Inspect local service and snapshot health.',file=sys.stderr)
        sys.exit(1)
