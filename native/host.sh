#!/usr/bin/env bash
# Sourced by the installer as root. No user-selected paths or service names.
check_host(){
  [[ -d /run/systemd/system && -e /sys/fs/cgroup/cgroup.controllers ]] || fail 'Public mode needs systemd and cgroup v2 on a dedicated Linux VM.'
  [[ -S /var/run/docker.sock ]] || fail 'Use the local rootful Docker Engine.'
  local need=0 tool reply
  for tool in /usr/bin/python3 openssl nft mount umount losetup mkfs.ext4; do
    command -v "$tool" >/dev/null || need=1
  done
  if ((need)); then
    command -v apt-get >/dev/null || fail 'Install python3, nftables, mount, util-linux and e2fsprogs.'
    printf '  Install missing host protection packages with apt? [y/N] '
    read -r reply </dev/tty
    [[ "$reply" == [Yy] ]] || fail 'Host protection packages required. No fallback was selected.'
    apt-get update
    apt-get --no-remove install -y python3 openssl nftables mount util-linux e2fsprogs
  fi
  /usr/bin/python3 -c 'import sys; sys.exit(sys.version_info < (3,10))' || fail 'Use Python 3.10 or newer on your VPS.'
  [[ "$(docker info --format '{{.CgroupVersion}}')" == 2 ]] || fail 'Docker must use cgroup v2.'
  if docker info --format '{{json .SecurityOptions}}' | grep -Eq 'userns|rootless'; then
    fail 'The host storage layout requires a dedicated rootful engine without UID remapping.'
  fi
  [[ "$(docker info --format '{{.SecurityOptions}}')" == *seccomp* ]] || fail 'Enable the default Docker seccomp policy before installing.'
  if [[ -n "$(docker volume ls -q --filter label=lol.swyve.sysactyl)" ]]; then
    if [[ "${1:-}" != migrate ]] && ! { [[ -f .env ]] && grep -Eq '^SYSACTYL_DATA_VOLUME=sysactyl_protected_[a-f0-9]{16}$' .env; }; then
      fail 'Private-mode volumes found. Use manage.sh migrate or a fresh VPS. No files were modified.'
    fi
  fi
  echo '  Checking host mounts, cgroup limits and the dedicated tenant firewall.'
  /usr/bin/python3 -EsB native/isolation.py --check || fail 'Host isolation requirements failed. Do not enable customer hosting.'
}

install_host(){
  install -d -m 0700 -o root -g root /opt/sysactyl-host
  install -m 0600 -o root -g root native/catalog.json native/agent.py native/isolation.py native/peers.py native/backup.sh native/offsite.sh native/operations.sh /opt/sysactyl-host/
  install -m 0644 -o root -g root native/sysactyl-host.service /etc/systemd/system/sysactyl-host.service
  install -m 0644 -o root -g root native/sysactyl-backup.service native/sysactyl-backup.timer native/sysactyl-offsite.service native/sysactyl-offsite.timer /etc/systemd/system/
  systemctl daemon-reload
  systemctl enable sysactyl-host.service
  systemctl restart sysactyl-host.service
  for _ in {1..25}; do
    if systemctl is-active --quiet sysactyl-host.service && /usr/bin/python3 -EsB native/isolation.py --status 2>/dev/null; then return; fi
    sleep 1
  done
  fail 'Host guard did not start. Inspect journalctl -u sysactyl-host.service. No private-mode fallback.'
}
