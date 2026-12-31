"""Runs unprivileged inside a short-lived volume helper. No Docker or panel access."""
import base64
import hashlib
import json
import os
import re
import secrets
import shutil
import stat
import subprocess
import sys
import tarfile
import time
import urllib.request
from pathlib import Path

ROOT = Path('/data')
BACKUPS = Path('/backup')
LIMIT = 16 * 1024**2
DIRFLAGS = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW


def require(ok, message='Invalid file or path'):
    if not ok:
        raise ValueError(message)


def pieces(name):
    if not name:
        return []
    p = name.split('/')
    require(len(name) <= 900 and len(p) <= 40)
    for part in p:
        require(part not in ('', '.', '..') and len(part.encode()) <= 240
                and not re.search(r'[\x00-\x1f\\\x7f]', part))
    return p


def directory(parts):
    # Pin each parent descriptor, including during concurrent game writes.
    fd = os.open(ROOT, DIRFLAGS)
    for part in parts:
        try:
            nxt = os.open(part, DIRFLAGS, dir_fd=fd)
        finally:
            os.close(fd)
        fd = nxt
    return fd


def usage():
    result = subprocess.check_output(['du', '-sb', '--', str(ROOT)], timeout=40)
    return int(result.split()[0])


def put(fd, name, data, replace=False):
    tmp = '.sysactyl-' + secrets.token_hex(16)
    handle = os.open(tmp, os.O_CREAT | os.O_WRONLY | os.O_EXCL | os.O_NOFOLLOW, 0o640, dir_fd=fd)
    try:
        with os.fdopen(handle, 'wb') as f:
            f.write(data)
        if replace:
            os.replace(tmp, name, src_dir_fd=fd, dst_dir_fd=fd)
        else:
            os.link(tmp, name, src_dir_fd=fd, dst_dir_fd=fd, follow_symlinks=False)
    finally:
        try:
            os.unlink(tmp, dir_fd=fd)
        except FileNotFoundError:
            pass


def paper_source(url):
    require(isinstance(url,str) and re.fullmatch(r'https://(?:fill|fill-data)\.papermc\.io/[^?#\s\\]+',url),
            'Untrusted Paper source')
    return url


class PaperRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,req,fp,code,msg,headers,newurl):
        return super().redirect_request(req,fp,code,msg,headers,paper_source(newurl))


def paper(version):
    headers = {'User-Agent': 'Sysactyl/1.0.1 (https://github.com/justweby-dev/sysactyl)'}
    def fetch(url, limit):
        opener=urllib.request.build_opener(urllib.request.ProxyHandler({}),PaperRedirect())
        with opener.open(urllib.request.Request(paper_source(url),headers=headers),timeout=50) as res:
            paper_source(res.geturl())
            data = res.read(limit + 1)
            require(len(data) <= limit, 'Paper download too large')
            return data
    require(re.fullmatch(r'1\.21\.[0-9]{1,2}', version), 'Unsupported Paper version')
    builds = json.loads(fetch(f'https://fill.papermc.io/v3/projects/paper/versions/{version}/builds', 4000000))
    files = [b['downloads']['server:default'] for b in builds if b.get('channel') == 'STABLE' and 'server:default' in b.get('downloads', {})]
    require(files, 'No stable Paper build for this version')
    info = files[0]
    data = fetch(info['url'], 128 * 1024**2)
    require(hashlib.sha256(data).hexdigest() == info['checksums']['sha256'], 'Paper checksum mismatch')
    return data


def seed(s):
    # An interrupted first install can resume. Never overwrite game files on retry.
    fd = directory([])
    def write(name, data):
        if not (ROOT / name).exists():
            put(fd, name, data)
    if s['runtime'] == 'node':
        write(s['entry'], b"""const http = require('node:http')
const app = http.createServer((request, response) => {
  response.setHeader('Content-Type', 'text/plain')
  response.end('Server online\\n')
})
app.listen(Number(process.env.PORT), '0.0.0.0', () => console.log('Listening on', process.env.PORT))
require('node:readline').createInterface({input:process.stdin}).on('line', line => {
  if (line === 'stop') app.close(() => process.exit(0))
  else if (line === 'status') console.log('Online for', Math.round(process.uptime()), 'seconds')
  else console.log('Commands: status, stop')
})
""")
    elif s['runtime'] == 'python':
        write(s['entry'], b"""from http.server import BaseHTTPRequestHandler, HTTPServer
import os
class Health(BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b'Server online\\n')
server = HTTPServer(('0.0.0.0', int(os.environ['PORT'])), Health)
print('Listening on', os.environ['PORT'])
server.serve_forever()
""")
    elif s['runtime']=='kit':
        if s['kit']=='static':
            (ROOT/'public').mkdir(exist_ok=True)
            public=directory(['public'])
            if not (ROOT/'public/index.html').exists():
                put(public,'index.html',b'<!doctype html><title>Sysactyl</title><h1>Server online</h1>')
            os.close(public)
        elif s['kit']=='mumble':
            write('murmur.ini',b'host=0.0.0.0\nport=64738\ndatabase=/data/mumble.sqlite\nusers=100\n')
        elif s.get('eula') is True and s['kit']!='bedrock':
            write('eula.txt',b'eula=true\n')
            write('server.properties',b'server-port=25565\nonline-mode=true\nenable-rcon=false\n')
    elif s['runtime']=='jar' and s.get('eula') is True:
        write('eula.txt',b'eula=true\n')
        write('server.properties',('server-port='+str(s['inside'])+'\nonline-mode=true\nenable-rcon=false\n').encode())
    elif s['runtime'] == 'paper':
        require(s.get('eula') is True, 'Confirm the Minecraft EULA first')
        if not (ROOT / 'server.jar').exists():
            write('server.jar', paper(s['version']))
        write('eula.txt', b'eula=true\n')
        write('server.properties', b'server-port=25565\nonline-mode=true\nenable-rcon=false\n')
    os.close(fd)
    return {'disk': usage()}


def checksum(path):
    h=hashlib.sha256()
    with path.open('rb') as source:
        for chunk in iter(lambda:source.read(1024*1024),b''):
            h.update(chunk)
    return h.hexdigest()


def archives(op, a):
    files = [p for p in BACKUPS.glob('*.tar.gz') if re.fullmatch(r'[0-9a-f]{24}\.tar\.gz', p.name)]
    if op == 'backups':
        return {'items': sorted([{'id': p.name[:-7], 'bytes': p.stat().st_size,'sealed':p.with_suffix('.sha256').is_file(),
                                  'at': int(p.stat().st_mtime * 1000)} for p in files],
                                key=lambda i: -i['at'])}
    if op == 'backup':
        require(len(files) < 3, 'Delete a snapshot before creating another')
        require(not any(p.name.startswith('.sx-restore-') for p in ROOT.iterdir()), 'Check unfinished recovery directories')
        temp = BACKUPS / 'building.tmp'
        target = BACKUPS / (secrets.token_hex(12) + '.tar.gz')
        def only_regular(info):
            require(info.isfile() or info.isdir(), 'Remove links and special files before backup')
            return info
        try:
            with tarfile.open(temp, 'w:gz', compresslevel=2) as tar:
                for child in ROOT.iterdir():
                    tar.add(child, arcname=child.name, filter=only_regular)
            target.with_suffix('.sha256').write_text(checksum(temp))
            temp.rename(target)
        finally:
            temp.unlink(missing_ok=True)
        return {'id': target.name[:-7]}
    require(re.fullmatch(r'[0-9a-f]{24}', a.get('backup', '')), 'Select a snapshot')
    path = BACKUPS / (a['backup'] + '.tar.gz')
    require(path in files, 'Snapshot missing')
    if op == 'dropBackup':
        path.unlink()
        path.with_suffix('.sha256').unlink(missing_ok=True)
        return {}
    require(op == 'restore')
    marker=path.with_suffix('.sha256')
    if marker.exists():
        require(marker.read_text()==checksum(path),'Snapshot checksum mismatch. Restore cancelled before modifying any file.')
    # Materialize the complete replacement before moving any original data.
    temp = ROOT / ('.sx-restore-' + secrets.token_hex(12))
    old = temp / 'old'
    new = temp / 'new'
    old.mkdir(parents=True)
    new.mkdir()
    try:
        with tarfile.open(path, 'r:gz') as tar:
            for info in tar:
                require(info.isfile() or info.isdir(), 'Unsafe snapshot entry')
                tar.extract(info, path=new, filter='data')
    except Exception:
        shutil.rmtree(temp)
        raise
    moved = []
    try:
        for child in ROOT.iterdir():
            if child != temp:
                child.rename(old / child.name)
        for child in new.iterdir():
            moved.append(child.rename(ROOT / child.name))
    except Exception:
        for dest in moved:
            dest.rename(new / dest.name)
        for child in old.iterdir():
            child.rename(ROOT / child.name)
        raise
    shutil.rmtree(temp)
    return {}


def handle(op, a, s):
    if op == 'seed':
        return seed(s)
    if op == 'disk':
        return {'disk': usage()}
    if op in ('backup', 'backups', 'dropBackup', 'restore'):
        return archives(op, a)
    path = pieces(a.get('path', ''))
    if op == 'list':
        fd = directory(path)
        items = []
        with os.scandir(fd) as entries:
            for item in entries:
                require(len(items) < 2000, 'Use SFTP for directories with over 2,000 entries')
                try:
                    st = item.stat(follow_symlinks=False)
                except FileNotFoundError:
                    continue
                kind = 'folder' if stat.S_ISDIR(st.st_mode) else 'file' if stat.S_ISREG(st.st_mode) else 'link'
                items.append({'name': item.name, 'type': kind, 'bytes': st.st_size})
        os.close(fd)
        return {'items': sorted(items, key=lambda x: (x['type'] != 'folder', x['name'].lower()))}
    require(path)
    fd = directory(path[:-1])
    name = path[-1]
    try:
        if op == 'read':
            n = os.open(name, os.O_RDONLY | os.O_NONBLOCK | os.O_NOFOLLOW, dir_fd=fd)
            with os.fdopen(n, 'rb') as f:
                st = os.fstat(f.fileno())
                require(stat.S_ISREG(st.st_mode) and st.st_nlink == 1)
                data = f.read(LIMIT+1)
                require(len(data) <= LIMIT, 'Use SFTP for files over 16 MiB')
                return {'data': base64.b64encode(data).decode(), 'hash': hashlib.sha256(data).hexdigest()}
        if op == 'mkdir':
            os.mkdir(name, 0o750, dir_fd=fd)
        elif op == 'delete':
            st = os.stat(name, dir_fd=fd, follow_symlinks=False)
            if stat.S_ISDIR(st.st_mode):
                os.rmdir(name, dir_fd=fd)
            else:
                os.unlink(name, dir_fd=fd)
        elif op == 'rename':
            target = pieces(a.get('name', ''))
            require(len(target) == 1)
            try:
                os.stat(target[0], dir_fd=fd, follow_symlinks=False)
            except FileNotFoundError:
                os.rename(name, target[0], src_dir_fd=fd, dst_dir_fd=fd)
            else:
                raise ValueError('Destination already exists')
        else:
            require(op == 'write')
            data = base64.b64decode(a['data'], validate=True)
            require(len(data) <= LIMIT, 'Use SFTP for files over 16 MiB')
            before = 0
            if a.get('hash'):
                current = handle('read', {'path': a['path']}, s)
                require(current['hash'] == a['hash'], 'File changed. Reload before editing.')
                before = len(base64.b64decode(current['data']))
            require(usage() - before + len(data) <= s['disk'] * 1024**3, 'Storage limit reached')
            put(fd, name, data, bool(a.get('hash')))
        return {}
    finally:
        os.close(fd)


if __name__ == '__main__':
    try:
        print(json.dumps(handle(*json.load(sys.stdin))))
    except Exception as e:
        msg = (str(e) if type(e) is ValueError else
               'Name in use' if isinstance(e, FileExistsError) else
               'File unavailable' if isinstance(e, FileNotFoundError) else
               'Volume operation failed. Check permissions, storage and the selected build.')
        print(json.dumps({'error': msg[:180]}))
