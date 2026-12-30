#!/usr/bin/env bash
# Sysactyl Community • run from a trusted Git checkout or extracted release.
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
fail(){ printf 'Sysactyl: %s\n' "$*" >&2; exit 1; }
domain=''
mode=edge
check=0
cloud=0
guided=0
upgrade=0
for arg in "$@"; do
  case "$arg" in
    --proxy) mode=proxy ;;
    --check) check=1 ;;
    --cloud) cloud=1 ;;
    --guided) guided=1 ;;
    --enable-native) upgrade=1 ;;
    --help|-h) echo 'Usage: bash install.sh [hostname] [--cloud] [--proxy] [--check]'; exit 0 ;;
    -*) fail "Unknown option $arg" ;;
    *) [[ -z "$domain" ]] || fail 'Give a single hostname.'; domain="$arg" ;;
  esac
done
if (( EUID != 0 && check == 0 )) && [[ -e .env && ! -r .env ]]; then
  exec sudo bash ./install.sh "$@"
fi
if [[ -e .env && ! -r .env && "$check" == 1 ]]; then
  fail 'Cannot read .env. Run sudo bash install.sh with your hostname, mode and --check.'
fi
if [[ -z "$domain" && -f .env ]]; then domain=$(sed -n 's/^DOMAIN=//p' .env); fi
if [[ -z "$domain" ]]; then
  printf 'Public hostname for your panel (e.g. panel.yourdomain.com): '
  read -r domain </dev/tty || fail 'Pass a hostname as the first argument.'
fi
domain="${domain,,}"
[[ ${#domain} -le 253 && "$domain" =~ ^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$ ]] || fail 'Use only a public DNS hostname. Omit https://, port and path.'
for f in Dockerfile native/Dockerfile native/disk.py native/sftp.py native/agent.py native/dns.py native.mjs public/native.js public/native.css compose.native.yaml compose.yaml Caddyfile get.sh manage.sh server.mjs features.mjs public/features.css public/roster.js public/motion.js public/graphs.js public/workspace.css monitor.mjs workspace.mjs public/icon.png public/integrations.css GUIDE.md shared.mjs icons.mjs nodekit.mjs views.mjs package.json public/app.css public/assets.css public/nodes.css provisioning.mjs rewards.mjs telemetry.mjs paper/SysactylLive.jar; do
  [[ -f "$f" ]] || fail "Missing $f. Run from a complete release."
done
[[ ! -L .env ]] || fail 'Refusing a symlinked .env.'
if [[ -e .env ]]; then
  [[ -f .env ]] && grep -Fxq "DOMAIN=$domain" .env && grep -Fxq "COMPOSE_PROFILES=$mode" .env || fail 'Existing .env differs. Keep the original mode and hostname or review .env before changing them.'
fi
printf '  [02/05] Sysactyl Community · https://%s · %s\n' "$domain" "$mode"
if ((check)); then echo 'Hostname, source and local configuration checks passed. No changes made.'; exit 0; fi
[[ $(uname -s) == Linux ]] || fail 'Install on the Linux VPS after connecting over SSH.'
if (( EUID != 0 )); then
  command -v sudo >/dev/null || fail 'Install using a VPS account with sudo privileges.'
  args=("$domain")
  if [[ "$mode" == proxy ]]; then args+=(--proxy); fi
  if ((guided)); then args+=(--guided); fi
  if ((cloud)); then args+=(--cloud); fi
  if ((upgrade)); then args+=(--enable-native); fi
  exec sudo bash ./install.sh "${args[@]}"
fi
if ((guided)) && [[ ! -f .env ]]; then
  if command -v python3 >/dev/null; then
    python3 native/dns.py "$domain" </dev/tty || echo '  DNS needs attention. Finish it before opening your panel.'
  else
    echo "  Point the DNS record for $domain at this VPS."
  fi
fi
echo '  [03/05] Checking Docker, ports and persistent storage'
# Use an existing Compose v2 installation. Offer OS packages only when needed.
if ! (command -v docker >/dev/null && docker compose version >/dev/null 2>&1); then
  command -v apt-get >/dev/null || fail 'Install Docker Engine and the docker compose plugin, then retry.'
  printf 'Docker Compose is missing. Install available Docker packages using apt? [y/N] '
  read -r reply </dev/tty || fail 'Install Docker Engine and Docker Compose v2 and retry.'
  [[ "$reply" == y || "$reply" == Y ]] || fail 'No packages installed.'
  apt-get update
  packages=()
  if ! command -v docker >/dev/null; then packages+=(docker.io); fi
  if apt-cache show docker-compose-plugin >/dev/null 2>&1; then packages+=(docker-compose-plugin)
  elif apt-cache show docker-compose-v2 >/dev/null 2>&1; then packages+=(docker-compose-v2)
  else fail 'Install the Docker Compose v2 plugin using the official Docker instructions, then run this again.'; fi
  apt-get --no-remove install -y "${packages[@]}"
fi
docker compose version >/dev/null || fail 'Install Docker Compose v2.'
docker info >/dev/null || fail 'The Docker service must be running.'
unset DOMAIN COMPOSE_PROFILES COMPOSE_FILE COMPOSE_PROJECT_NAME SYSACTYL_CLOUD PTERO_PLAYER_URL PTERO_PLAYER_BINDINGS PTERO_PLAYER_KEY
fresh=0
if [[ ! -e .env ]]; then
  fresh=1
  if docker volume inspect sysactyl_app_data >/dev/null 2>&1; then
    fail 'Existing Sysactyl data volume found. Resume in the original installation directory or restore its .env first.'
  fi
  if command -v ss >/dev/null; then
    if [[ "$mode" == edge && -n "$(ss -H -ltn '( sport = :80 or sport = :443 )')" ]]; then
      fail 'Ports 80 or 443 are in use. Add --proxy and use your existing HTTPS proxy.'
    fi
    [[ -z "$(ss -H -ltn 'sport = :3030')" ]] || fail 'Port 3030 is already occupied. Free it or adjust the Compose loopback port before installation.'
  fi
fi
if ((fresh||upgrade)); then
  [[ -S /var/run/docker.sock ]] || fail 'Native mode requires a local Docker Engine on /var/run/docker.sock.'
  ram=$(awk '/MemTotal/ {printf "%d", $2*0.72/1024}' /proc/meminfo)
  volume=$(docker info --format '{{.DockerRootDir}}')
  disk=$(df -Pk "$volume" | awk 'NR==2 {printf "%d",$4*0.70/1024}')
  ((ram>=1024 && disk>=1024)) || fail 'Leave at least 1 GiB each for native RAM and storage after overhead.'
  (( ram > 4194304 )) && ram=4194304
  (( disk > 10485760 )) && disk=10485760
  if ((fresh)); then
    (umask 077; set -C; printf 'DOMAIN=%s\nCOMPOSE_PROFILES=%s\nSYSACTYL_CLOUD=%s\n' "$domain" "$mode" "$cloud" > .env)
  fi
  # Keep Cloud on for legacy installations that previously had no feature flags.
  if ((upgrade)) && ! grep -q '^SYSACTYL_CLOUD=' .env; then
    printf '\nSYSACTYL_CLOUD=1\n' >> .env
  fi
  if ! grep -q '^COMPOSE_FILE=' .env; then
    printf '\nCOMPOSE_FILE=compose.yaml:compose.native.yaml\nNATIVE_RAM_MB=%s\nNATIVE_DISK_MB=%s\n' "$ram" "$disk" >> .env
  else
    grep -qx 'COMPOSE_FILE=compose.yaml:compose.native.yaml' .env || fail 'Check custom Compose files before enabling native mode.'
  fi
fi
chmod 600 .env
docker compose config --quiet
echo '  [04/05] Building selected services'
if grep -qx 'COMPOSE_FILE=compose.yaml:compose.native.yaml' .env; then
  echo '  Native daemon enabled. Only the daemon receives Docker socket access.'
  docker compose build app daemon
else
  docker compose build app
fi
echo 'Keep this terminal private. First setup prints a random password once.'
docker compose run --rm --no-deps -T app node server.mjs setup
echo '  [05/05] Starting services'
docker compose up -d
if [[ "$mode" == proxy ]]; then
  echo 'Forward your existing HTTPS virtual host to http://127.0.0.1:3030 and preserve the original Host header.'
else
  echo 'Caddy will request HTTPS. Verify DNS and allow inbound TCP 80 and 443.'
fi
printf 'Open https://%s after HTTPS is active. Sign in as owner and change the password under Account.\n' "$domain"
printf '\n  Guide        https://%s/guide\n  Manage       bash manage.sh\n  Integration  sudoedit .env\n' "$domain"
if command -v curl >/dev/null; then
  for attempt in {1..15}; do
    if curl -fs --max-time 2 -H "Host: $domain" http://127.0.0.1:3030/login >/dev/null; then
      echo '  OK · Local login page responded.'
      if grep -qx 'COMPOSE_FILE=compose.yaml:compose.native.yaml' .env; then
        docker compose exec -T daemon docker version --format '  OK · Native daemon connected to Docker {{.Server.Version}}'
        echo '  Open Servers to deploy. Review ports and capacity under Admin > Nodes.'
      fi
      if grep -qx 'SYSACTYL_CLOUD=0' .env; then echo '  Cloud is off. Enable later with bash manage.sh cloud-on.'; else echo '  Cloud enabled.'; fi
      if curl -fs --max-time 6 "https://$domain/install.sh" | cmp -s get.sh - && curl -fs --max-time 6 "https://$domain/" | cmp -s get.sh -; then
        printf '  OK · Public installer verified\n  Share        bash <(curl -s https://%s)\n' "$domain"
      else
        echo '  HTTPS pending. Run bash manage.sh status before sharing.'
      fi
      exit 0
    fi
    sleep 1
  done
  fail 'Application did not respond. Inspect bash manage.sh logs.'
fi
echo '  Inspect the services with bash manage.sh status.'
