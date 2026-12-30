#!/usr/bin/env bash
# Run through systemd with a private, operator-managed Restic environment.
set -euo pipefail
umask 077
[[ $EUID == 0 && -n ${RESTIC_REPOSITORY:-} && -n ${RESTIC_PASSWORD_FILE:-} ]] || {
  echo 'Use sudo bash manage.sh offsite after configuring /etc/sysactyl/restic.env.' >&2
  exit 1
}
[[ -f "$RESTIC_PASSWORD_FILE" && ! -L "$RESTIC_PASSWORD_FILE" && $(stat -c '%u:%a' "$RESTIC_PASSWORD_FILE") =~ ^0:(400|600)$ ]]
exec 9>/run/sysactyl-offsite.lock
flock -n 9
root=/var/lib/sysactyl-host
case "${1:-save}" in
  save)
    shopt -s nullglob
    paths=()
    if [[ ! -f "$root/listener.json" ]]; then
      systemctl start sysactyl-backup.service
      db=(/var/backups/sysactyl/panel-*.sqlite.gz)
      ((${#db[@]})) || exit 1
      paths+=("${db[-1]}")
    fi
    for ready in "$root"/volumes/*/ready; do
      slot=${ready%/ready}
      [[ ${slot##*/} =~ ^[a-f0-9]{32}$ && ! -L "$slot" && ! -L "$slot/backup" && ! -L "$slot/backup/files" ]]
      mountpoint -q "$slot/backup" || { echo 'Unattached snapshot disk. Check the host service.' >&2; exit 1; }
      found=0
      for archive in "$slot"/backup/files/*.tar.gz; do
        [[ ${archive##*/} =~ ^[0-9a-f]{24}\.tar\.gz$ && -f "$archive" && ! -L "$archive" ]]
        marker=${archive%.gz}.sha256
        if [[ -e "$marker" ]]; then
          [[ -f "$marker" && ! -L "$marker" && $(<"$marker") == "$(sha256sum "$archive" | cut -d' ' -f1)" ]]
          paths+=("$marker")
        else
          gzip -t "$archive"
        fi
        paths+=("$archive")
        found=1
      done
      if ((!found)); then echo "No game snapshot for ${slot##*/}. Create one under Backups." >&2; fi
    done
    ((${#paths[@]})) || { echo 'No checked archives available.' >&2; exit 1; }
    restic backup --tag sysactyl -- "${paths[@]}"
    restic check ;;
  list) restic snapshots --tag sysactyl ;;
  recover)
    [[ ${2:-} =~ ^[0-9a-f]{8,64}$ ]] || { echo 'Give an exact snapshot ID.' >&2; exit 1; }
    dest=$(mktemp -d /var/backups/sysactyl-recovery-XXXXXXXX)
    printf 'Staging area %s\n' "$dest"
    restic restore "$2" --tag sysactyl --verify --target "$dest"
    /usr/bin/python3 -I - "$dest" <<'PY'
import gzip,hashlib,os,pathlib,shutil,sqlite3,sys,tempfile
root=pathlib.Path(sys.argv[1])
count=0
for directory,dirs,files in os.walk(root,followlinks=False):
    for name in dirs+files:
        path=pathlib.Path(directory)/name
        if path.is_symlink() or not (path.is_file() or path.is_dir()):
            raise SystemExit('Unexpected recovery entry')
    for name in files:
        path=pathlib.Path(directory)/name
        if name.endswith('.sqlite.gz'):
            with tempfile.TemporaryDirectory(dir=root) as temp:
                db=pathlib.Path(temp)/'check.sqlite'
                with gzip.open(path) as src, db.open('xb') as dst:
                    shutil.copyfileobj(src,dst)
                conn=sqlite3.connect(db.as_uri()+'?mode=ro&immutable=1',uri=True)
                conn.execute('PRAGMA trusted_schema=OFF')
                if conn.execute('PRAGMA integrity_check').fetchall()!=[('ok',)]:
                    raise SystemExit('SQLite integrity check failed')
                conn.close()
        elif name.endswith('.tar.gz'):
            marker=path.with_suffix('.sha256')
            if marker.exists():
                h=hashlib.sha256()
                with path.open('rb') as src:
                    for part in iter(lambda:src.read(1024*1024),b''):
                        h.update(part)
                if h.hexdigest()!=marker.read_text().strip():
                    raise SystemExit('Game snapshot mismatch')
            with gzip.open(path) as src:
                while src.read(1024*1024):
                    pass
        elif name.endswith('.tar.sha256'):
            continue
        else:
            raise SystemExit('Unexpected file in recovery set')
        count+=1
if not count:
    raise SystemExit('No recoverable archives found')
print('Verified archives:',count)
PY
    echo 'Original installation unchanged. Review the staged files before recovery.' ;;
  *) exit 1 ;;
esac
