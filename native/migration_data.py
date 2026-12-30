"""Offline migration helper. Runs without root or network access, reading a read-only source."""
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import sqlite3
import stat
import sys
import time


def require(condition, message):
    if not condition:
        raise ValueError(message)


def digest(path):
    value=hashlib.sha256()
    with path.open('rb') as src:
        for block in iter(lambda:src.read(1024*1024),b''):
            value.update(block)
    return value.digest()


def clone(src, dst):
    require(not any(dst.iterdir()),'Destination must be empty')
    for item in src.iterdir():
        mode=item.lstat().st_mode
        out=dst/item.name
        if stat.S_ISDIR(mode):
            out.mkdir(mode=0o700)
            clone(item,out)
        elif stat.S_ISREG(mode):
            with item.open('rb') as old, out.open('xb') as new:
                shutil.copyfileobj(old,new,1024*1024)
                new.flush()
                os.fsync(new.fileno())
            require(digest(item)==digest(out),'Verification failed')
            out.chmod(0o700 if mode & 0o111 else 0o600)
            meta=item.stat()
            os.utime(out,ns=(meta.st_atime_ns,meta.st_mtime_ns))
        else:
            raise ValueError('Move links and special files out of this volume first')


def plan(db):
    require(db.execute('PRAGMA integrity_check').fetchall()==[('ok',)],'Database integrity check failed')
    require(not db.execute('PRAGMA foreign_key_check').fetchone(),'Inconsistent database')
    local=db.execute('SELECT node FROM native_settings WHERE id=1').fetchone()
    require(local and local[0],'Select the native node before conversion')
    output={}
    for sid,phase,node,spec in db.execute('SELECT sid,phase,node,spec FROM native_jobs ORDER BY sid'):
        if phase in ('Retired','Cancelled','Declined'):
            continue
        require(phase=='Ready' and node==local[0] and spec,'Resolve pending or suspended jobs before migrating')
        spec=json.loads(spec)
        require(not any(k in spec for k in ('guarded','migrated','peer')),'Unsupported storage profile')
        state=db.execute('SELECT state,ref,ram,disk FROM servers WHERE id=?',(sid,)).fetchone()
        require(state==('Ready','native-'+spec['key'],spec['ram'],spec['disk']),'Server metadata mismatch')
        output[str(sid)]=spec
    return output


def convert(db, expected, mapping):
    db.execute('BEGIN IMMEDIATE')
    try:
        require(plan(db)==expected and set(expected)==set(mapping),'Deployment list changed')
        require(len(set(mapping.values()))==len(mapping),'Duplicate destination')
        for sid,old in expected.items():
            key=mapping[sid]
            require(re.fullmatch('[0-9a-f]{32}',key) and key!=old['key'],'Invalid destination')
            new={**old,'key':key,'guarded':True,'migrated':True,'mbps':100}
            db.execute("UPDATE servers SET state='Queued',ref=NULL WHERE id=?",(sid,))
            db.execute("UPDATE native_jobs SET phase='Waiting',spec=?,error='',updated=0 WHERE sid=?",(json.dumps(new),sid))
        db.execute('UPDATE native_settings SET paused=0,auto=0 WHERE id=1')
        db.execute('DELETE FROM sessions')
        db.execute('DELETE FROM native_tokens')
        db.execute("INSERT INTO audit(uid,info,ts) SELECT id,?,? FROM users WHERE role='Owner'",('Converted private volumes to protected storage',int(time.time()*1000)))
        require(db.execute('PRAGMA integrity_check').fetchall()==[('ok',)],'Converted database check failed')
        db.commit()
    except Exception:
        db.rollback()
        raise


if __name__=='__main__':
    old,new=Path('/old'),Path('/new')
    action=sys.argv[1]
    if action=='copy':
        clone(old,new)
    elif action=='plan':
        # Planning takes place on a verified copy, including any WAL.
        db=sqlite3.connect('file:/new/sysactyl.sqlite?mode=rw',uri=True)
        print(json.dumps(plan(db)))
        db.close()
    elif action=='commit':
        db=sqlite3.connect('file:/new/sysactyl.sqlite?mode=rw',uri=True)
        convert(db,**json.loads(sys.stdin.read()))
        db.close()
    else:
        raise SystemExit(2)
