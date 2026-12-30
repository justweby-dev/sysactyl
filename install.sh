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
profile=host
require_host=0
worker=''
for arg in "$@"; do
  case "$arg" in
    --proxy) mode=proxy ;;
    --worker=/*) worker=${arg#--worker=} ;;
    --private) profile=private ;;
    --public) profile=host; require_host=1 ;;
    --check) check=1 ;;
    --cloud) cloud=1 ;;
    --guided) guided=1 ;;
    --enable-native) upgrade=1 ;;
    --help|-h) echo 'Usage: bash install.sh [hostname] [--cloud] [--proxy] [--public|--private] [--check]'; exit 0 ;;
    -*) fail "Unknown option $arg" ;;
    *) [[ -z "$domain" ]] || fail 'Give a single hostname.'; domain="$arg" ;;
  esac
done
if [[ -n "$worker" ]]; then
  [[ -f "$worker" && ! -L "$worker" && ! -e .env && -z "$domain" && "$profile" == host && "$cloud" == 0 ]] || fail 'Use --worker=/absolute/path/to/worker.json on a dedicated VPS without a panel.'
  domain=worker.internal
elif [[ -f /var/lib/sysactyl-host/listener.json && ! -e .env ]]; then
  fail 'Remote worker installed. Use a separate VPS for the panel.'
fi
if ((require_host)) && [[ "$profile" == private ]]; then fail 'Choose only one storage profile.'; fi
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
for f in native/migrate.py native/migration_data.py native/offsite.sh native/operations.sh native/sysactyl-offsite.service native/sysactyl-offsite.timer pterodactyl-eggs.json LICENSE-PTERODACTYL.md native/catalog.json native/peers.py native/verify.sh export.mjs native/backup.sh native/sysactyl-backup.timer native/sysactyl-backup.service compose.host.yaml native/host.sh native/sysactyl-host.service native/isolation.py Dockerfile native/Dockerfile native/disk.py native/sftp.py native/agent.py native/dns.py auth.mjs native.mjs public/native.js public/native.css compose.native.yaml compose.yaml Caddyfile get.sh manage.sh server.mjs features.mjs public/features.css public/roster.js public/motion.js public/graphs.js public/workspace.css monitor.mjs workspace.mjs public/icon.png public/integrations.css GUIDE.md shared.mjs icons.mjs nodekit.mjs views.mjs package.json public/app.css public/assets.css public/nodes.css provisioning.mjs rewards.mjs telemetry.mjs paper/SysactylLive.jar; do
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
  if [[ -n "$worker" ]]; then args=("--worker=$worker"); fi
  if [[ "$mode" == proxy ]]; then args+=(--proxy); fi
  if ((guided)); then args+=(--guided); fi
  if ((cloud)); then args+=(--cloud); fi
  if ((upgrade)); then args+=(--enable-native); fi
  if [[ "$profile" == private ]]; then args+=(--private); fi
  if ((require_host)); then args+=(--public); fi
  exec sudo bash ./install.sh "${args[@]}"
fi
if ((guided)) && [[ ! -f .env ]]; then
  if ! command -v python3 >/dev/null && command -v apt-get >/dev/null; then
    printf '  Install Python 3 for optional Cloudflare DNS setup? [y/N] '
    read -r reply </dev/tty
    if [[ "$reply" == [Yy] ]]; then apt-get update && apt-get --no-remove install -y python3 || echo '  Configure your DNS manually.'; fi
  fi
  if command -v python3 >/dev/null; then
    python3 native/dns.py "$domain" </dev/tty || echo '  DNS needs attention. Finish it before opening your panel.'
  else
    echo "  Point the DNS record for $domain at this VPS."
  fi
fi
echo '  [03/05] Checking Docker, ports and persistent storage'
# Prefer existing packages. Never replace an existing Docker installation or OS repository.
install_engine(){
  command -v apt-get >/dev/null || fail 'Install Docker Engine and its Compose plugin, then retry.'
  local answer distro suite signed file url
  local -a packages=()
  printf '  Install missing Docker packages with apt? [y/N] '
  read -r answer </dev/tty || fail 'Install Docker Engine and Docker Compose v2 and retry.'
  [[ "$answer" == [yY] ]] || fail 'No packages installed.'
  apt-get update
  if apt-cache show docker-compose-plugin >/dev/null 2>&1; then
    if ! command -v docker >/dev/null; then packages+=(docker-ce docker-ce-cli containerd.io docker-buildx-plugin); fi
    packages+=(docker-compose-plugin)
  elif apt-cache show docker-compose-v2 >/dev/null 2>&1; then
    if ! command -v docker >/dev/null; then packages+=(docker.io); fi
    if apt-cache show docker-buildx >/dev/null 2>&1; then packages+=(docker-buildx); fi
    packages+=(docker-compose-v2)
  else
    command -v docker >/dev/null && fail 'Keep the existing engine. Install its matching Compose v2 plugin and retry.'
    [[ -r /etc/os-release ]] || fail 'Install Docker Engine and Compose from docs.docker.com.'
    distro=$(. /etc/os-release; printf '%s' "$ID")
    suite=$(. /etc/os-release; printf '%s' "${UBUNTU_CODENAME:-${VERSION_CODENAME:-}}")
    [[ "$distro" =~ ^(debian|ubuntu)$ && "$suite" =~ ^[a-z][a-z0-9]+$ ]] || fail 'Install Docker Engine and Compose from docs.docker.com.'
    signed=/etc/apt/keyrings/sysactyl-docker.asc
    file=/etc/apt/sources.list.d/sysactyl-docker.sources
    url="https://download.docker.com/linux/$distro"
    if [[ -e "$file" || -L "$file" || -e "$signed" || -L "$signed" ]] ||
       grep -qs 'download.docker.com/linux/' /etc/apt/sources.list /etc/apt/sources.list.d/*.list /etc/apt/sources.list.d/*.sources; then
      fail 'Existing Docker package configuration found. Check apt sources and install the Docker Compose plugin.'
    fi
    printf '  Compose is missing from the configured sources. Add the official Docker apt repository for %s %s? [y/N] ' "$distro" "$suite"
    read -r answer </dev/tty
    [[ "$answer" == [Yy] ]] || fail 'Docker repository unchanged.'
    apt-get --no-remove install -y ca-certificates curl
    curl --proto '=https' -fsS --max-time 20 "$url/dists/$suite/Release" -o /dev/null || fail 'No Docker repository available for this release.'
    [[ -d /etc/apt/keyrings ]] || install -d -m 0755 /etc/apt/keyrings
    if ! curl --proto '=https' -fsS --max-time 20 "$url/gpg" -o "$signed"; then rm -f "$signed"; fail 'Cannot download the Docker signing key.'; fi
    printf 'Types: deb\nURIs: %s\nSuites: %s\nComponents: stable\nArchitectures: %s\nSigned-By: %s\n' "$url" "$suite" "$(dpkg --print-architecture)" "$signed" > "$file"
    chmod 0644 "$signed" "$file"
    if ! apt-get update || ! apt-cache show docker-compose-plugin >/dev/null 2>&1; then
      rm -f "$signed" "$file"
      fail 'Docker repository unavailable. Removed the two new apt files.'
    fi
    packages+=(docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin)
  fi
  apt-get --no-remove install -y "${packages[@]}"
  if ! docker info >/dev/null 2>&1 && command -v systemctl >/dev/null; then systemctl start docker; fi
}
if ! (command -v docker >/dev/null && docker compose version >/dev/null 2>&1); then install_engine; fi
docker compose version >/dev/null || fail 'Install Docker Compose v2.'
docker info >/dev/null || fail 'The Docker service must be running.'
unset SYSACTYL_DATA_VOLUME DOMAIN COMPOSE_PROFILES COMPOSE_FILE COMPOSE_PROJECT_NAME SYSACTYL_CLOUD SYSACTYL_HOST_GUARD NATIVE_BIND NATIVE_HOST NATIVE_PORTS NATIVE_DISK_MB NATIVE_RAM_MB PTERO_PLAYER_URL PTERO_PLAYER_BINDINGS PTERO_PLAYER_KEY
if [[ -n "$worker" ]]; then
  source ./native/host.sh
  check_host
  docker build --tag sysactyl-native:local --file native/Dockerfile .
  /usr/bin/python3 -EsB native/peers.py join "$worker"
  install_host
  echo '  Worker paired. Restrict private TCP 9443 to the panel, then verify this node under Admin > Native daemon.'
  exit 0
fi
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
if ((!fresh && !upgrade)); then
  if grep -Fxq 'COMPOSE_FILE=compose.yaml:compose.host.yaml' .env; then
    profile=host
  elif ((require_host)); then
    fail 'Existing storage is not protected. Follow SECURITY.md for migration. No downgrade or automatic conversion.'
  else
    profile=private
  fi
fi
if [[ "$profile" == host ]]; then
  # shellcheck source=native/host.sh
  source ./native/host.sh
  check_host
fi
if ((fresh||upgrade)); then
  [[ -S /var/run/docker.sock ]] || fail 'Native mode requires a local Docker Engine on /var/run/docker.sock.'
  overlay=compose.native.yaml
  ram=$(awk '/MemTotal/ {printf "%d", $2*0.72/1024}' /proc/meminfo)
  volume=$(docker info --format '{{.DockerRootDir}}')
  disk=$(df -Pk "$volume" | awk 'NR==2 {printf "%d",$4*0.70/1024}')
  if [[ "$profile" == host ]]; then
    overlay=compose.host.yaml
    disk=$(df -Pk /var/lib/sysactyl-host/volumes | awk 'NR==2 {r=$2/10; if(r<2097152)r=2097152; printf "%d",($4-r)*0.40/1024}')
    ram=$(awk '/MemTotal/ {printf "%d", ($2-1048576)*0.80/1024}' /proc/meminfo)
  fi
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
    printf '\nCOMPOSE_FILE=compose.yaml:%s\nNATIVE_RAM_MB=%s\nNATIVE_DISK_MB=%s\n' "$overlay" "$ram" "$disk" >> .env
  else
    grep -Fxq "COMPOSE_FILE=compose.yaml:$overlay" .env || fail 'Check custom Compose files before enabling native mode.'
  fi
fi
chmod 600 .env
if [[ "$profile" == host ]] && ! grep -q '^SYSACTYL_MFA_KEY=' .env; then
  printf '\nSYSACTYL_MFA_KEY=%s\n' "$(/usr/bin/python3 -EsB -c 'import secrets;print(secrets.token_hex(32))')" >> .env
fi
unset SYSACTYL_MFA_KEY
docker compose config --quiet
echo '  [04/05] Building selected services'
if [[ "$profile" == host ]]; then
  echo '  Installing host service, kernel-backed storage and restricted tenant networking.'
  docker compose --profile node-build build app helper
  install_host
elif grep -qx 'COMPOSE_FILE=compose.yaml:compose.native.yaml' .env; then
  echo '  Private mode. Do not accept untrusted customers.'
  echo '  Native daemon enabled. Only the daemon receives Docker socket access.'
  echo '  For private testing, restrict game and SFTP ports in your VPS provider firewall.'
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
printf '\n  Guide        https://%s/guide\n  Directory    %s\n  Manage       sudo bash %q/manage.sh\n  Integration  sudoedit %q/.env\n' "$domain" "$PWD" "$PWD" "$PWD"
if command -v curl >/dev/null; then
  for attempt in {1..15}; do
    if curl -fs --max-time 2 -H "Host: $domain" http://127.0.0.1:3030/login >/dev/null; then
      echo '  OK · Local login page responded.'
      if [[ "$profile" == host ]]; then
        /usr/bin/python3 -EsB native/isolation.py --status
        systemctl enable --now sysactyl-backup.timer
        systemctl start sysactyl-backup.service || fail 'Check journalctl -u sysactyl-backup. Initial database backup failed.'
        echo '  OK · Checked database backup scheduled every six hours. Copy backups off this host.'
        echo '  Enroll your authenticator under Account. Back up the private .env separately.'
        echo '  After enrollment run bash manage.sh verify in the installation folder.'
        echo '  Review quotas and ports in Admin > Native daemon before opening registration.'
      elif grep -qx 'COMPOSE_FILE=compose.yaml:compose.native.yaml' .env; then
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
