#!/usr/bin/env bash
# Sysactyl Community · public installer. Read the script before running it.
set -euo pipefail
repo=https://github.com/justweby-dev/sysactyl.git
fail(){ printf 'Sysactyl · %s\n' "$*" >&2; exit 1; }
if [[ -t 1 && -z "${NO_COLOR:-}" ]]; then printf '\033[38;5;208m'; fi
printf '\n  Sysactyl    /    Community 1.0 RC   ·   Linux VPS\n'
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
# Direct invocations from an existing checkout keep that deployment in place.
target=/var/www/sysactyl
admin=()
if ((EUID)); then admin=(sudo); fi
if [[ -d .git && -f ./install.sh && -f ./get.sh && ! -L .git ]]; then
  : # Explicit source checkout, including earlier installations.
elif [[ ! -e "$target" && ! -L "$target" && -f ./sysactyl/.env && -d ./sysactyl/.git && ! -L ./sysactyl ]]; then
  cd ./sysactyl
elif [[ ! -e "$target" && ! -L "$target" && -f "$HOME/sysactyl/.env" && -d "$HOME/sysactyl/.git" && ! -L "$HOME/sysactyl" ]]; then
  cd "$HOME/sysactyl"
else
  # Use root only for the protected checkout. Interactive prompts read /dev/tty.
  if ((EUID)); then
    command -v sudo >/dev/null || fail 'Run on the VPS as root or with sudo.'
  fi
  "${admin[@]}" bash -euo pipefail -s -- "$target" "$repo" <<'CHECKOUT'
dest=$1; repo=$2
umask 027
[[ ! -L /var/www && ! -L "$dest" ]] || { echo 'Refusing a symlink at the installation path.' >&2; exit 1; }
if [[ ! -d /var/www ]]; then install -d -m 0755 -o root -g root /var/www; fi
safe_dir(){
  [[ -d "$1" && ! -L "$1" && $(stat -c %u "$1") == 0 ]] && (( (8#$(stat -c %a "$1") & 0022) == 0 ))
}
safe_dir /var/www || { echo 'The parent /var/www must be root-owned without group or public write access.' >&2; exit 1; }
if [[ ! -e "$dest" ]]; then
  echo "  [01/05] Downloading the public release to $dest"
  tmp=$(mktemp -d /var/www/.sysactyl-XXXXXXXX)
  trap 'rm -rf -- "$tmp"' EXIT
  git clone --quiet --depth 1 --branch main -- "$repo" "$tmp"
  chmod 0750 "$tmp"
  if getent group sudo >/dev/null; then chgrp sudo "$tmp"; fi
  mv -T -n -- "$tmp" "$dest"
  [[ ! -d "$tmp" ]] || { echo 'Another installer created the directory. Retry.'; exit 1; }
  trap - EXIT
fi
safe_dir "$dest" && safe_dir "$dest/.git" || { echo "Refusing to overwrite or trust an unrelated $dest." >&2; exit 1; }
cd "$dest"
origin=$(git remote get-url origin)
[[ "${origin%.git}" == "${repo%.git}" && -f ./get.sh && ! -L ./get.sh && -f ./install.sh && ! -L ./install.sh ]] || { echo 'Check the existing Sysactyl checkout.' >&2; exit 1; }
CHECKOUT
  # Run in a new process so the same command works with Bash process substitution.
  exec "${admin[@]}" bash -c 'cd /var/www/sysactyl && exec bash ./get.sh "$@"' sysactyl "$@"
fi
origin=$(git remote get-url origin)
[[ "${origin%.git}" == "${repo%.git}" ]] || fail 'This directory belongs to a different project.'
printf '  Revision    %s\n  Directory   %s\n\n' "$(git rev-parse --short HEAD)" "$PWD"
if [[ -e .env ]]; then
  for arg in "$@"; do if [[ "$arg" == --check ]]; then exec bash ./install.sh "$@"; fi; done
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
