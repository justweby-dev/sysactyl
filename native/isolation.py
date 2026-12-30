"""Linux host only. No web process or customer image receives mount privileges."""
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import threading
import time

ROOT = Path('/var/lib/sysactyl-host')
POOL = ROOT / 'volumes'
IPC = ROOT / 'ipc'
GIB = 1024**3
LOCK = threading.RLock()
EXPECTED = None
RULES = """add table inet sysactyl_guard
delete table inet sysactyl_guard
table inet sysactyl_guard {
 chain host {
  type filter hook input priority -10; policy accept;
  iifname "sxv*" ct direction reply ct state established,related accept
  iifname "sxv*" drop
 }
 chain transit {
  type filter hook forward priority -10; policy accept;
  iifname "sxv*" ct direction reply ct state established,related accept
  iifname "sxv*" meta nfproto ipv6 drop
  iifname "sxv*" ip daddr { 0.0.0.0/8, 10.0.0.0/8, 100.64.0.0/10, 127.0.0.0/8, 168.63.129.16, 169.254.0.0/16, 172.16.0.0/12, 192.0.0.0/24, 192.0.2.0/24, 192.88.99.0/24, 192.168.0.0/16, 198.18.0.0/15, 198.51.100.0/24, 203.0.113.0/24, 224.0.0.0/4, 240.0.0.0/4 } drop
  iifname "sxv*" ip daddr { 1.1.1.1, 1.0.0.1 } udp dport 53 accept
  iifname "sxv*" ip daddr { 1.1.1.1, 1.0.0.1 } tcp dport 53 accept
  iifname "sxv*" tcp dport { 80, 443 } accept
  iifname "sxv*" drop
 }
}
"""


class Fault(Exception):
    pass


def require(ok, reason='Storage verification failed. Inspect the host service.'):
    if not ok:
        raise Fault(reason)


def execute(*args, data=None, timeout=60):
    try:
        return subprocess.run(args, input=data, timeout=timeout, capture_output=True,
                              check=True, encoding='utf8').stdout.strip()
    except (subprocess.SubprocessError, OSError) as err:
        print('Host command failed:', args[0], str(getattr(err, 'stderr', '') or '')[:250], flush=True)
        raise Fault('Host protection failed at ' + args[0] + '. Check the service journal.') from err


def private(path, mode=0o700):
    path.mkdir(mode=mode, exist_ok=True)
    st = path.lstat()
    require(stat.S_ISDIR(st.st_mode) and st.st_uid == 0 and st.st_gid == 0 and not (st.st_mode & 0o022))
    path.chmod(mode)


def firewall_state():
    return hashlib.sha256(execute('nft', '-sn', 'list', 'table', 'inet', 'sysactyl_guard', timeout=5).encode()).digest()


def firewall():
    require(EXPECTED and firewall_state() == EXPECTED,
            'Tenant firewall changed. Restart the Sysactyl host service before resuming.')


def initialize():
    global EXPECTED
    require(os.geteuid()==0, 'This service runs on the dedicated Linux host.')
    private(ROOT)
    private(POOL)
    private(IPC, 0o755)
    for name in ['docker','nft','mkfs.ext4','mount','umount','losetup']:
        require(shutil.which(name), 'Host dependency missing: '+name)
    require(Path('/sys/fs/cgroup/cgroup.controllers').is_file(), 'Use Linux cgroup v2.')
    controllers=Path('/sys/fs/cgroup/cgroup.controllers').read_text().split()
    require({'cpu','memory','pids'} <= set(controllers), 'CPU, memory and PID limits are required.')
    execute('losetup', '--find')
    execute('nft','-c','-f','-',data=RULES)
    execute('nft','-f','-',data=RULES)
    EXPECTED=firewall_state()
    firewall()


def slot(s):
    require(re.fullmatch('[0-9a-f]{32}', s['key']) and type(s['disk']) is int and 1<=s['disk']<=8192)
    return POOL / s['key']


def sync_dir(path):
    fd=os.open(path, os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def space():
    usage=shutil.disk_usage(POOL)
    return max(0,usage.free-max(2*GIB,usage.total//10))


def allocate(img, size):
    # Never truncate an existing image. Only rename a completed, preallocated filesystem.
    tmp=img.with_suffix('.partial')
    tmp.unlink(missing_ok=True)
    require(space()>=size, 'Not enough physical space for this plan and the host reserve.')
    try:
        with tmp.open('xb') as f:
            os.posix_fallocate(f.fileno(),0,size)
            os.fsync(f.fileno())
        execute('mkfs.ext4','-q','-F','-m','0','-E','nodiscard,lazy_itable_init=0,lazy_journal_init=0',
                str(tmp),timeout=300)
        require(tmp.stat().st_blocks*512>=size,'A filesystem with physical preallocation is required.')
        with tmp.open('rb') as f:
            os.fsync(f.fileno())
        tmp.rename(img)
        sync_dir(img.parent)
    finally:
        tmp.unlink(missing_ok=True)


def verify(img, target, size):
    st=img.lstat()
    require(stat.S_ISREG(st.st_mode) and st.st_uid==0 and st.st_nlink==1 and st.st_size==size)
    require(target.is_mount() and not target.is_symlink())
    dev=target.stat().st_dev
    number=f'{os.major(dev)}:{os.minor(dev)}'
    require(Path('/sys/dev/block', number, 'loop/backing_file').read_text().strip()==str(img))
    mounts=[line.split() for line in Path('/proc/self/mountinfo').read_text().splitlines() if line.split()[4]==str(target)]
    require(len(mounts)==1)
    row=mounts[0]
    require(row[2]==number and row[3]=='/' and row[row.index('-')+1]=='ext4' and
            {'rw','nosuid','nodev'}<=set(row[5].split(',')))
    statfs=os.statvfs(target)
    require(0 < statfs.f_blocks*statfs.f_frsize <= size)
    return statfs


def setup(s, create=False):
    with LOCK:
        path=slot(s)
        size=s['disk']*GIB
        if create:
            private(path)
        require(path.is_dir() and not path.is_symlink(), 'Storage missing. Automatic replacement is disabled.')
        marker=path/'ready'
        if marker.exists():
            require(marker.read_text()==str(size))
            create=False
        else:
            require(create,'Storage initialization incomplete. Retry deployment.')
        required=sum(size for v in ('data','backup') if not (path/(v+'.img')).exists())
        require(not required or create,'Missing storage image. Restore it from backup.')
        require(required<=space(), 'Insufficient disk for data, snapshots and the host reserve.')
        for item in ('data','backup'):
            img,target=path/(item+'.img'),path/item
            if not img.exists():
                allocate(img,size)
            if not target.is_mount():
                private(target)
                require(not any(target.iterdir()),'Refusing to cover existing files at the mount point.')
                require(img.is_file() and not img.is_symlink() and img.stat().st_size==size)
                execute('mount','-t','ext4','-o','loop,nodev,nosuid,noatime',str(img),str(target))
            verify(img,target,size)
            files=target/'files'
            if create and not files.exists():
                files.mkdir(mode=0o700)
                os.chown(files,1000,1000)
                sync_dir(target)
            require(files.is_dir() and not files.is_symlink() and files.stat().st_uid==1000 and
                    files.stat().st_dev==target.stat().st_dev)
        if create:
            temp=path/'ready.tmp'
            temp.write_text(str(size))
            temp.replace(marker)
            sync_dir(path)


def usage(s, item='data'):
    d=slot(s)
    fs=verify(d/(item+'.img'),d/item,s['disk']*GIB)
    return (fs.f_blocks-fs.f_bfree)*fs.f_frsize,fs.f_bavail*fs.f_frsize


def source(s,item):
    usage(s,item)
    directory=slot(s) / item / 'files'
    require(directory.is_dir() and not directory.is_symlink() and directory.stat().st_dev==directory.parent.stat().st_dev)
    return str(directory)


def bridge(s):
    return 'sxv'+s['key'][:12]


def mark(s, running):
    marker=slot(s)/'resume'
    if running and s.get('restart') is True:
        marker.touch(mode=0o600)
    else:
        marker.unlink(missing_ok=True)
    sync_dir(marker.parent)


def wanted(s):
    return (slot(s)/'resume').is_file()


def destroy(s):
    # A busy mount is an error. Never detach lazily or remove a file still in use.
    with LOCK:
        path=slot(s)
        if not path.exists():
            return
        require(path.is_dir() and not path.is_symlink())
        for item in ('data','backup'):
            img,target=path/(item+'.img'),path/item
            if target.is_mount():
                verify(img,target,s['disk']*GIB)
                execute('umount',str(target))
            if target.exists():
                require(not target.is_mount() and not target.is_symlink())
                target.rmdir()
            if img.exists():
                for attempt in range(16):
                    if not execute('losetup','-j',str(img)):
                        break
                    time.sleep(.15)
                else:
                    raise Fault('Disk still attached. Retry removal after the server has stopped.')
                img.unlink()
            img.with_suffix('.partial').unlink(missing_ok=True)
        for name in ('ready','ready.tmp','resume'):
            (path/name).unlink(missing_ok=True)
        path.rmdir()
        sync_dir(POOL)

def preflight():
    # Mount a disposable image on the actual backing filesystem. No real server is involved.
    import secrets
    require(os.geteuid()==0)
    private(ROOT)
    private(POOL)
    execute('nft','-c','-f','-',data=RULES)
    execute('losetup','--find')
    path=POOL/('probe-'+secrets.token_hex(8))
    path.mkdir(mode=0o700)
    target=path/'mounted'
    target.mkdir()
    image=path/'probe.img'
    size=64*1024**2
    try:
        allocate(image,size)
        execute('mount','-t','ext4','-o','loop,nodev,nosuid,noatime',str(image),str(target))
        verify(image,target,size)
        with (target/'limit-test').open('xb') as f:
            try:
                os.posix_fallocate(f.fileno(),0,size+4096)
            except OSError as err:
                import errno
                require(err.errno in (errno.ENOSPC,errno.EDQUOT),'Unexpected quota response.')
            else:
                raise Fault('Kernel did not enforce the filesystem boundary.')
    finally:
        if target.is_mount():
            execute('umount',str(target))
        target.rmdir()
        image.unlink(missing_ok=True)
        path.rmdir()
    print('  OK · Kernel rejected an allocation beyond the test volume limit.')


def status():
    import socket
    import http.client
    with socket.socket(socket.AF_UNIX) as sock:
        sock.settimeout(10)
        sock.connect(str(IPC/'control.sock'))
        body=b'{"op":"health"}'
        sock.sendall(b'POST / HTTP/1.0\r\nHost: localhost\r\nContent-Length: '+str(len(body)).encode()+b'\r\n\r\n'+body)
        response=http.client.HTTPResponse(sock)
        response.begin()
        result=json.loads(response.read())
        require(result.get('protected') and result.get('version'),'Host service unavailable.')
        print('  OK · Hard quotas and tenant firewall active. Docker '+result['version'])


if __name__=='__main__':
    import sys
    os.umask(0o077)
    try:
        if sys.argv[1:]==['--check']:
            preflight()
        elif sys.argv[1:]==['--status']:
            status()
        else:
            sys.exit('Specify --check or --status')
    except (OSError,Fault) as err:
        sys.exit(str(err))
