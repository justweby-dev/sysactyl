#!/usr/bin/env bash
# Sysactyl Community · public installer. Read the script before running it.
set -euo pipefail
repo=https://github.com/justweby-dev/sysactyl.git
fail(){ printf 'Sysactyl · %s\n' "$*" >&2; exit 1; }
if [[ -t 1 && -z "${NO_COLOR:-}" ]]; then printf '\033[38;5;208m'; fi
printf '\n  Sysactyl    /    Community 0.7   ·   Linux VPS\n'
if [[ -t 1 && -z "${NO_COLOR:-}" ]]; then printf '\033[0m'; fi
printf '  Source      %s\n\n' "$repo"
case "${1:-}" in
  --help|-h) printf 'Usage: bash get.sh [your.hostname] [--cloud] [--proxy] [--public|--private] [--guided] [--check]\nRun without arguments for guided setup. Run inside an existing checkout for the maintenance menu.\n'; exit 0 ;;
esac
[[ $(uname -s) == Linux ]] || fail 'Open SSH to the Linux VPS first.'
if ! command -v git >/dev/null; then
  command -v apt-get >/dev/null || fail 'Install Git and retry.'
  printf '  Git is required. Install Git with apt? [y/N] '
  read -r answer </dev/tty || fail 'Install Git first.'
  [[ "$answer" == [Yy] ]] || fail 'No packages installed.'
  runner=()
  if (( EUID != 0 )); then runner=(sudo); fi
  "${runner[@]}" apt-get update
  "${runner[@]}" apt-get --no-remove install -y git ca-certificates
fi
if [[ -f ./install.sh && -d .git && ! -L .git ]]; then
  :
elif [[ -e sysactyl ]]; then
  [[ -d sysactyl/.git && ! -L sysactyl && ! -L sysactyl/.git ]] || fail 'The sysactyl path already exists. Use a different directory.'
  cd sysactyl
else
  echo '  [01/05] Downloading the public release'
  git clone --quiet --depth 1 --branch main -- "$repo" sysactyl
  cd sysactyl
fi
origin=$(git remote get-url origin)
[[ "${origin%.git}" == "${repo%.git}" ]] || fail 'This directory belongs to a different project.'
printf '  Revision    %s\n  Directory   %s\n\n' "$(git rev-parse --short HEAD)" "$PWD"
if [[ -e .env ]]; then
  if [[ "${1:-}" == --check || "${2:-}" == --check || "${3:-}" == --check ]]; then exec bash ./install.sh "$@"; fi
  [[ -f manage.sh ]] || fail 'Older release detected. Back up the database, then use git pull --ff-only and sudo docker compose up -d --build.'
  echo '  Existing installation found. Your configuration will be preserved.'
  exec bash ./manage.sh
fi
if (( $# == 0 )); then
  printf '\n  Install Sysactyl on a dedicated VPS\n  Uses a root service, ext4 disk images and a tenant firewall.\n\n  1   Panel + protected native daemon (recommended)\n  2   Panel + protected native daemon + Cloud\n  3   Check hostname syntax and release files\n  0   Exit\n\n  Choose [1]  '
  read -r pick </dev/tty || fail 'Pass your hostname after the command.'
  case "${pick:-1}" in
    1) ;;
    2) set -- --cloud ;;
    3) set -- --check ;;
    0) exit 0 ;;
    *) fail 'Select 0, 1, 2 or 3.' ;;
  esac
  if [[ "$pick" != 3 ]]; then
    set -- "$@" --guided
    if command -v ss >/dev/null && [[ -n "$(ss -H -ltn '( sport = :80 or sport = :443 )')" ]]; then
      printf '  Ports 80 or 443 already in use. Use your existing web proxy? [y/N]  '
      read -r answer </dev/tty
      [[ "$answer" == [Yy] ]] || fail 'No changes made to your existing web server.'
      set -- "$@" --proxy
    fi
  fi
fi
exec bash ./install.sh "$@"
