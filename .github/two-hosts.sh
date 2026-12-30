#!/usr/bin/env bash
# Disposable GitHub-hosted runner only. Never run installation tests in a user's checkout.
set -euo pipefail
[[ "$RUNNER_ENVIRONMENT" == github-hosted && "$GITHUB_REPOSITORY" == justweby-dev/sysactyl &&
   "$GITHUB_EVENT_NAME" == push && "$GITHUB_REF" == refs/heads/main && ! -e .env &&
   ! -d /var/lib/sysactyl-host && ! -e /sys/class/net/sxlab0 ]]
umask 077
root=$(pwd)
work=$(mktemp -d "$RUNNER_TEMP/sysactyl-lab.XXXXXXXX")
teardown(){
  if [[ -n "${vm:-}" ]]; then kill "$vm" 2>/dev/null || true; wait "$vm" || true; fi
  if [[ -n "${tap:-}" ]]; then sudo ip link del sxlab0 || true; fi
  rm -rf -- "$work"
}
trap teardown EXIT
cd "$work"
sudo apt-get update -qq
sudo apt-get install -y --no-install-recommends qemu-system-x86 qemu-utils cloud-image-utils genisoimage acl nftables ubuntu-keyring >/dev/null
image=noble-server-cloudimg-amd64.img
for file in SHA256SUMS SHA256SUMS.gpg "$image"; do
  curl --proto '=https' --retry 3 -fSsL "https://cloud-images.ubuntu.com/noble/current/$file" -o "$file"
done
gpgv --keyring /usr/share/keyrings/ubuntu-cloudimage-keyring.gpg SHA256SUMS.gpg SHA256SUMS
awk -v im="$image" '$2=="*" im || $2==im {print}' SHA256SUMS | sha256sum --check -
qemu-img create -q -f qcow2 -F qcow2 -b "$work/$image" worker.img 16G
ssh-keygen -q -t ed25519 -f worker -N ''
ssh-keygen -q -t ed25519 -f tester -N ''
echo "192.168.247.2 $(cat worker.pub)" >known_hosts
cat >config <<EOF
#cloud-config
ssh_pwauth: false
ssh_authorized_keys:
  - $(cat tester.pub)
ssh_keys:
  ed25519_private: |
$(sed 's/^/    /' worker)
  ed25519_public: $(cat worker.pub)
EOF
cat >net <<'EOF'
version: 2
ethernets:
  external:
    match:
      macaddress: "52:54:00:ab:30:01"
    dhcp4: true
  vpn:
    match:
      macaddress: "52:54:00:ab:30:02"
    addresses: [192.168.247.2/24]
EOF
cloud-localds --network-config=net seed.img config
sudo ip tuntap add dev sxlab0 mode tap user "$(id -un)"
tap=1
sudo ip addr add 192.168.247.1/24 dev sxlab0
sudo ip link set dev sxlab0 up
accel=(-accel tcg,thread=multi -cpu max)
if [[ -c /dev/kvm ]]; then
  sudo setfacl -m "u:$(id -un):rw" /dev/kvm
  accel=(-accel kvm -cpu host)
fi
echo "Starting worker VM with ${accel[1]}"
qemu-system-x86_64 "${accel[@]}" -smp 2 -m 3584 -no-reboot -display none -monitor none -serial file:boot.log \
  -drive file=worker.img,if=virtio,format=qcow2 -drive file=seed.img,if=virtio,format=raw,readonly=on \
  -netdev user,id=net0 -device virtio-net-pci,netdev=net0,mac=52:54:00:ab:30:01 \
  -netdev tap,id=lan,ifname=sxlab0,script=no,downscript=no -device virtio-net-pci,netdev=lan,mac=52:54:00:ab:30:02 &
vm=$!
remote(){
  ssh -o BatchMode=yes -o ConnectTimeout=4 -o IdentitiesOnly=yes -o HostKeyAlgorithms=ssh-ed25519 \
      -o StrictHostKeyChecking=yes -o UserKnownHostsFile="$work/known_hosts" -i "$work/tester" ubuntu@192.168.247.2 "$@"
}
for i in {1..80}; do
  if remote true 2>/dev/null; then break; fi
  kill -0 "$vm"
  sleep 3
done
remote 'cloud-init status --wait && uname -r'
[[ "$(cat /proc/sys/kernel/random/boot_id)" != "$(remote 'cat /proc/sys/kernel/random/boot_id')" ]]
remote 'sudo apt-get update -qq && sudo DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends docker.io docker-compose-v2 nftables openssl e2fsprogs >/dev/null && sudo systemctl enable --now docker'
cd "$root"
git archive HEAD | remote 'sudo mkdir -p /var/www/sysactyl && sudo tar -C /var/www/sysactyl -xf -'
echo 'Installing protected panel'
sudo bash install.sh cloud.example.com --public --proxy >"$work/panel.log" 2>&1 || { grep '^Sysactyl:' "$work/panel.log" || true; exit 1; }
sudo bash manage.sh pair 2 192.168.247.2
sudo cat /var/lib/sysactyl-host/worker-2.json | remote 'sudo install -m 0400 /dev/stdin /root/node.json'
echo 'Installing protected worker'
remote 'cd /var/www/sysactyl && sudo bash install.sh --worker=/root/node.json && sudo rm /root/node.json'
[[ "$(docker info -f '{{.ID}}')" != "$(remote "sudo docker info -f '{{.ID}}'")" ]]
SYSACTYL_PAIR_TEST=1 SYSACTYL_LAB_LOG="$work/panel.log" node --test --test-name-pattern='Two hosts' native.test.mjs
remote 'test -z "$(sudo docker ps -aq --filter label=lol.swyve.sysactyl)" && sudo test -z "$(sudo find /var/lib/sysactyl-host -name "*.img" -print -quit)"'
echo 'Verified separate Linux boots, Docker daemons, remote placement and cleanup'
