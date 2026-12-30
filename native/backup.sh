#!/usr/bin/env bash
set -euo pipefail
umask 077
dir=/var/backups/sysactyl
[[ ! -L "$dir" ]]
install -d -m 0700 -o root -g root "$dir"
exec 9>"$dir/.lock"
flock -n 9
app=$(docker ps --filter label=com.docker.compose.project=sysactyl --filter label=com.docker.compose.service=app --format '{{.ID}}')
[[ "$app" =~ ^[0-9a-f]{12,64}$ ]] || { echo 'A single Sysactyl app must be running.' >&2; exit 1; }
tmp=$(mktemp "$dir/.panel-XXXXXXXX")
trap 'rm -f -- "$tmp"' EXIT
docker exec --user 1000:1000 "$app" node /app/export.mjs > "$tmp"
gzip -t "$tmp"
dest="$dir/panel-$(date -u +%Y%m%dT%H%M%S%NZ).sqlite.gz"
mv -- "$tmp" "$dest"
echo "Saved checked panel backup $dest"
shopt -s nullglob
files=("$dir"/panel-????????T???????????????Z.sqlite.gz)
while (( ${#files[@]} > 12 )); do
  rm -- "${files[0]}"
  files=("${files[@]:1}")
done
