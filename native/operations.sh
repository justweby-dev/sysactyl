#!/usr/bin/env bash
set -euo pipefail
umask 077
[[ $EUID == 0 && -d /opt/sysactyl-host && -d /var/lib/sysactyl-host ]] || { echo 'Use sudo on a protected host.' >&2; exit 1; }
case "$1" in
  sandbox)
    [[ -z "$(docker ps -aq --filter label=lol.swyve.sysactyl)" ]] || { echo 'Choose sandbox isolation before creating any servers.'; exit 1; }
    docker run --rm --runtime=runsc --network none --cap-drop ALL --user 1000:1000 \
      --read-only --security-opt no-new-privileges --entrypoint python3 sysactyl-native:local -c 'print("runsc probe passed")'
    systemctl stop sysactyl-host.service
    trap 'systemctl start sysactyl-host.service' EXIT
    [[ -z "$(docker ps -aq --filter label=lol.swyve.sysactyl)" ]] || exit 1
    touch /var/lib/sysactyl-host/require-runsc
    systemctl start sysactyl-host.service
    trap - EXIT
    echo 'New workloads now require runsc. Check the host service before enabling requests.' ;;
  offsite|copies|recover)
    [[ -x /usr/bin/restic ]] || { echo 'Install the restic package on this node.'; exit 1; }
    file=/etc/sysactyl/restic.env
    [[ -f "$file" && ! -L "$file" && $(stat -c '%u:%a' "$file") =~ ^0:(400|600)$ ]] || {
      echo 'Configure root-only /etc/sysactyl/restic.env as described in OPERATIONS.md.'; exit 1;
    }
    if [[ "$1" == offsite ]]; then
      systemctl start sysactyl-offsite.service
      systemctl enable --now sysactyl-offsite.timer
    else
      args=(list)
      if [[ "$1" == recover ]]; then
        [[ ${2:-} =~ ^[a-f0-9]{8,64}$ ]] || { echo 'Give a snapshot ID from manage.sh copies.'; exit 1; }
        args=(recover "$2")
      fi
      systemd-run --quiet --wait --pipe --collect -p "EnvironmentFile=$file" \
        /bin/bash /opt/sysactyl-host/offsite.sh "${args[@]}"
    fi ;;
  *) exit 1 ;;
esac
