#!/usr/bin/env bash
# Public installer entry point. A normal checkout also works without this script.
set -euo pipefail
repo=https://github.com/justweby-dev/sysactyl.git
if [[ -e sysactyl ]]; then
  echo 'The sysactyl folder exists. To resume, enter it and run bash install.sh with your original hostname.' >&2
  exit 1
fi
if ! command -v git >/dev/null; then
  echo 'Install Git first. On Ubuntu run sudo apt-get update && sudo apt-get install -y git' >&2
  exit 1
fi
git clone --depth 1 --branch main -- "$repo" sysactyl
cd sysactyl
exec bash ./install.sh "$@"
