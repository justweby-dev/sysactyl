#!/usr/bin/env bash
# Five-minute load rehearsal, never point at customer infrastructure.
set -euo pipefail
[[ "$RUNNER_ENVIRONMENT" == github-hosted && "$GITHUB_REPOSITORY" == justweby-dev/sysactyl &&
   ! -e .env && ! -d /var/lib/sysactyl-host && ! -d /opt/sysactyl-host ]]
root=$(mktemp -d "$RUNNER_TEMP/load.XXXXXXXX")
trap 'rm -rf "$root"' EXIT
if ! command -v nft >/dev/null; then sudo apt-get update -qq && sudo apt-get install -y nftables; fi
sudo bash install.sh load.example.com --public --cloud --proxy >/dev/null
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=load.example.com \
  -addext 'subjectAltName=DNS:load.example.com' -keyout "$root/key" -out "$root/cert" 2>/dev/null
node .github/load-lab.mjs "$root/cert" "$root/key"
