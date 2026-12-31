#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
case "${1:-}" in
  sandbox|offsite|copies|recover)
    if ((EUID)); then exec sudo bash /opt/sysactyl-host/operations.sh "$@"; fi
    exec bash /opt/sysactyl-host/operations.sh "$@" ;;
esac
[[ -f .env && ! -L .env ]] || { echo 'Run bash install.sh with your hostname first.' >&2; exit 1; }
admin=()
if (( EUID != 0 )); then admin=(sudo); fi
unset SYSACTYL_MFA_KEY SYSACTYL_HOST_GUARD NATIVE_BIND NATIVE_HOST NATIVE_PORTS NATIVE_DISK_MB NATIVE_RAM_MB
unset SYSACTYL_DATA_VOLUME DOMAIN COMPOSE_PROJECT_NAME COMPOSE_FILE COMPOSE_PROFILES SYSACTYL_CLOUD
compose(){ "${admin[@]}" docker compose "$@"; }
host=$("${admin[@]}" sed -n 's/^DOMAIN=//p' .env)
mode=$("${admin[@]}" sed -n 's/^COMPOSE_PROFILES=//p' .env)
[[ "$host" =~ ^[a-z0-9.-]+$ && "$mode" =~ ^(edge|proxy)$ ]] || { echo 'Inspect DOMAIN and COMPOSE_PROFILES in .env.'; exit 1; }
printf '\n  Sysactyl    /    %s    ·    %s\n\n' "$host" "$mode"
protected=0
if "${admin[@]}" grep -Fxq 'COMPOSE_FILE=compose.yaml:compose.host.yaml' .env; then protected=1; fi
action="${1:-}"
if [[ -z "$action" ]]; then
  printf '  1   Service status and connection checks\n  2   Backup database\n  3   Backup and update from GitHub\n  4   Restart services\n  5   Recent logs\n  6   Resume installation\n  7   Enable native daemon\n  8   Enable Cloud\n  9   Disable Cloud\n  10  Verify protected hosting\n  11  Enable scheduled Restic copies\n  12  List Restic snapshots\n  13  Audit panel protections and database recovery\n  0   Exit\n\n  Choose [1]  '
  read -r action </dev/tty
fi
backup(){
  if ((protected)); then
    "${admin[@]}" systemctl start sysactyl-backup.service
    echo '  Database snapshot saved in /var/backups/sysactyl. Keep the original .env separately.'
    return
  fi
  umask 077
  mkdir -p "$HOME/sysactyl-backups"
  local archive
  archive=$(mktemp "$HOME/sysactyl-backups/backup-$(date -u +%Y%m%d-%H%M%S)-XXXXXX.tar.gz")
  echo '  Pausing the panel for a consistent database backup.'
  compose ps --status running --services | grep -qx app || { echo 'Start the app before using automatic backup.'; return 1; }
  trap 'compose start app >/dev/null || true' EXIT
  compose stop app
  compose run --rm -T --no-deps app tar -C /app/data -czf - . > "$archive"
  tar -tzf "$archive" | grep -Fx './sysactyl.sqlite' >/dev/null
  compose start app
  trap - EXIT
  printf '  Database backup    %s\n  Keep a private .env copy separately.\n' "$archive"
}
case "${action:-1}" in
  1|status)
    compose ps
    if ((protected)); then
      "${admin[@]}" /usr/bin/python3 -EsB native/isolation.py --status
      "${admin[@]}" systemctl is-active sysactyl-backup.timer
      "${admin[@]}" systemctl show sysactyl-backup.service -p Result
      "${admin[@]}" ls -lt /var/backups/sysactyl | head -4 || true
    fi
    echo '  DNS records'
    getent ahosts "$host" | head -n 3 || echo '  Check your DNS.'
    if command -v curl >/dev/null; then
      curl -fsS --max-time 5 -H "Host: $host" http://127.0.0.1:3030/login >/dev/null && echo '  OK · local app' || echo '  Check app logs.'
      curl -fsS --max-time 8 "https://$host/install.sh" | cmp -s get.sh - && curl -fsS --max-time 8 "https://$host/" | cmp -s get.sh - && echo '  OK · HTTPS installer verified' || echo '  Check HTTPS and reverse proxy.'
    fi ;;
  2|backup) backup ;;
  3|update)
    [[ $(git branch --show-current) == main && $(git remote get-url origin) =~ ^https://github\.com/justweby-dev/sysactyl(\.git)?$ ]] || { echo 'Expected the official main branch.'; exit 1; }
    git diff --quiet && git diff --cached --quiet || { echo 'Preserve your local changes before updating.'; exit 1; }
    git fetch origin main
    if [[ "$(git rev-parse HEAD)" == "$(git rev-parse FETCH_HEAD)" ]]; then echo '  Already on the latest commit.'; exit 0; fi
    git log --oneline HEAD..FETCH_HEAD | head -n 12 || true
    printf '  Back up and install the fetched revision? [y/N] '
    read -r confirm </dev/tty
    [[ "$confirm" == [yY] ]] || exit 0
    backup
    git merge --ff-only FETCH_HEAD
    if ((protected)); then exec bash ./manage.sh resume; fi
    compose config --quiet
    compose up -d --build
    compose ps ;;
  4|restart) if ((protected)); then "${admin[@]}" systemctl restart sysactyl-host.service; fi; compose restart ;;
  5|logs) compose logs --tail 70 ;;
  6|resume) if [[ "$mode" == proxy ]]; then exec bash install.sh "$host" --proxy; fi; exec bash install.sh "$host" ;;
  7|native)
    if ((protected)); then echo '  Protected native daemon already configured.'; exit 0; fi
    if "${admin[@]}" grep -qx 'COMPOSE_FILE=compose.yaml:compose.native.yaml' .env; then
      echo '  Private storage detected. Review OPERATIONS.md and use sudo bash manage.sh migrate.'
      exit 0
    fi
    printf '  The protected root service manages Docker, storage and a dedicated firewall table. Back up and enable it? [y/N] '
    read -r confirm </dev/tty
    [[ "$confirm" == [Yy] ]] || exit 0
    backup
    args=("$host" --enable-native --public)
    if [[ "$mode" == proxy ]]; then args+=(--proxy); fi
    exec bash ./install.sh "${args[@]}" ;;
  8|9|cloud-on|cloud-off)
    value=0
    if [[ "$action" == 8 || "$action" == cloud-on ]]; then value=1; fi
    if "${admin[@]}" grep -q '^SYSACTYL_CLOUD=' .env; then
      "${admin[@]}" sed -i "s/^SYSACTYL_CLOUD=.*/SYSACTYL_CLOUD=$value/" .env
    else
      printf '\nSYSACTYL_CLOUD=%s\n' "$value" | "${admin[@]}" tee -a .env >/dev/null
    fi
    compose up -d --no-deps --force-recreate app
    echo '  Cloud preference saved. Existing balances and order history have been kept.' ;;
  migrate)
    [[ $EUID == 0 ]] || { echo 'Use sudo bash manage.sh migrate'; exit 1; }
    grep -Fxq 'COMPOSE_FILE=compose.yaml:compose.native.yaml' .env || { echo 'Migration requires an existing private native installation.'; exit 1; }
    [[ ! -f /var/lib/sysactyl-host/listener.json ]] || exit 1
    export DOCKER_HOST=unix:///var/run/docker.sock
    unset DOCKER_CONTEXT
    fail(){ echo "$*" >&2; exit 1; }
    source native/host.sh
    check_host migrate
    [[ -z "$(docker ps -q --filter label=lol.swyve.sysactyl)" ]] || fail 'Stop every game and close all SFTP sessions first.'
    echo 'Migration pauses the panel, copies all volumes, and switches to protected storage. Keep an independent backup. See OPERATIONS.md.'
    printf '  Type MIGRATE to proceed: '
    read -r confirm </dev/tty
    [[ "$confirm" == MIGRATE ]] || exit 0
    docker compose build daemon
    docker compose stop app daemon
    /usr/bin/python3 -EsB native/migrate.py
    exec bash ./manage.sh resume ;;
  pair)
    ((protected)) || { echo 'Pairing requires protected installation.'; exit 1; }
    [[ $# == 3 ]] || { echo 'Usage: sudo bash manage.sh pair NODE_ID PRIVATE_IPV4'; exit 1; }
    "${admin[@]}" /usr/bin/python3 -EsB /opt/sysactyl-host/peers.py pair "$2" "$3" ;;
  10|verify) "${admin[@]}" bash native/verify.sh "${2:-}" ;;
  13|audit)
    [[ $# -le 2 && ( -z "${2:-}" || "${2:-}" == --local ) ]] || { echo 'Usage: sudo bash manage.sh audit [--local]'; exit 1; }
    "${admin[@]}" bash native/verify.sh "${2:-}"
    "${admin[@]}" /usr/bin/python3 -EsB native/audit.py ;;
  11) exec bash ./manage.sh offsite ;;
  12) exec bash ./manage.sh copies ;;
  0|exit) exit 0 ;;
  *) echo 'Choose status, backup, update, restart, logs or resume.'; exit 1 ;;
esac
