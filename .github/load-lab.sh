#!/usr/bin/env bash
# Five-minute load rehearsal, never point at customer infrastructure.
set -euo pipefail
[[ "$RUNNER_ENVIRONMENT" == github-hosted && "$GITHUB_REPOSITORY" == justweby-dev/sysactyl &&
   ! -e .env && ! -d /var/lib/sysactyl-host && ! -d /opt/sysactyl-host ]]
root=$(mktemp -d "$RUNNER_TEMP/load.XXXXXXXX")
trap 'docker rm -f sysactyl-load-edge >/dev/null 2>&1 || true; rm -rf "$root"' EXIT
if ! command -v nft >/dev/null; then sudo apt-get update -qq && sudo apt-get install -y nftables; fi
sudo bash install.sh load.example.com --public --cloud --proxy >/dev/null
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=load.example.com \
  -addext 'subjectAltName=DNS:load.example.com' -keyout "$root/key" -out "$root/cert" 2>/dev/null
cat >"$root/Caddyfile" <<'CONFIG'
{
  auto_https off
  admin off
}
https://load.example.com:18443 {
  bind 127.0.0.1
  tls /lab/cert /lab/key
  reverse_proxy 127.0.0.1:3030 {
    header_up Host load.example.com
  }
}
CONFIG
docker run --rm -d --name sysactyl-load-edge --network host --cap-drop=ALL --security-opt=no-new-privileges \
  -v "$root:/lab:ro" caddy:2-alpine caddy run --config /lab/Caddyfile >/dev/null
curl -fsS --retry 10 --retry-all-errors --retry-delay 1 --max-time 4 --cacert "$root/cert" \
  --resolve load.example.com:18443:127.0.0.1 https://load.example.com:18443/login >/dev/null
node .github/load-lab.mjs "$root/cert"
