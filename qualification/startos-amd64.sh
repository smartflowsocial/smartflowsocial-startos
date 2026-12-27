#!/usr/bin/env bash
set -euo pipefail

test "$(uname -m)" = x86_64
test -c /dev/kvm
sudo setfacl -m "u:$(id -un):rw" /dev/kvm
sudo apt-get update -qq
sudo apt-get install -y --no-install-recommends qemu-system-x86 qemu-utils ovmf socat expect >/dev/null
fixture=$(mktemp -d)
trap 'if test -f "$fixture/vm.pid"; then kill "$(cat "$fixture/vm.pid")" 2>/dev/null || true; fi' EXIT
cd "$fixture"
curl -fsSL --retry 2 -o startos.iso https://startos-images.nyc3.cdn.digitaloceanspaces.com/v0.4.3/startos-0.4.3-3b46d63_x86_64.iso &
iso_pid=$!
curl -fsSL --retry 2 -o start-cli https://github.com/Start9Labs/start-technologies/releases/download/start-cli/v3.0.0/start-cli_x86_64-linux
echo '289c76f8d6c6917774d7835befc2d1d6d10b7ca455b0fbc26f6467d4bda086f6  start-cli' | sha256sum -c
chmod 700 start-cli
gh release download v1.0.2-test.1 --repo "$GITHUB_REPOSITORY" \
  --pattern '*x86_64.s9pk' --pattern testing-public-key.pem
gh release download v1.0.2_1 --repo "$GITHUB_REPOSITORY" \
  --pattern '*x86_64.s9pk' --pattern SHA256SUMS --pattern signing-public-key.pem
sha256sum -c --ignore-missing SHA256SUMS
echo '9e6f3e7f1092e32f7f2a566b4f5fb9321f8b1197ae894e73403dadb3633789ad  smartflowsocial-v1.0.2-test.1-x86_64.s9pk' | sha256sum -c
wait "$iso_pid"
echo 'fe98340d9fce7295ea9c8db3b93843c330f4108a2e4b79df5533bf8a19601ecb  startos.iso' | sha256sum -c
cp /usr/share/OVMF/OVMF_VARS_4M.fd vars.fd
qemu-img create -f qcow2 server.qcow2 64G
qemu-system-x86_64 -machine q35,accel=kvm -cpu host -smp 4 -m 4096 \
  -drive if=pflash,format=raw,readonly=on,file=/usr/share/OVMF/OVMF_CODE_4M.fd \
  -drive if=pflash,format=raw,file=vars.fd \
  -drive if=none,id=osiso,media=cdrom,format=raw,readonly=on,file=startos.iso \
  -device virtio-scsi-pci -device scsi-cd,drive=osiso,bootindex=1 \
  -drive if=none,id=osdisk,format=qcow2,file=server.qcow2 \
  -device virtio-blk-pci,drive=osdisk,bootindex=2 -device virtio-rng-pci \
  -netdev user,id=vmnet,restrict=on,hostfwd=tcp:127.0.0.1:48280-:80,hostfwd=tcp:127.0.0.1:48443-:443,hostfwd=tcp:127.0.0.1:48222-:22 \
  -device virtio-net-pci,netdev=vmnet -display none -serial file:serial.log \
  -monitor unix:monitor,server=on,wait=off -pidfile vm.pid -daemonize
echo 'Booted official StartOS ISO on a native AMD64 KVM VM'
setup=(./start-cli -H http://127.0.0.1:48280)
for step in $(seq 1 36); do
  if "${setup[@]}" setup status > setup-status.json 2>/dev/null; then break; fi
  sleep 5
done
jq -e '.status == "needs-install"' setup-status.json
drive=$("${setup[@]}" setup disk list | jq -er 'if length == 1 and .[0].logicalname == "/dev/vda" and .[0].capacity == 68719476736 then .[0].stablePath else error("Expected only the disposable disk") end')
guid=$("${setup[@]}" setup install-os "$drive" --data-drive "$drive" --wipe | jq -er .guid)
umask 077
openssl rand -hex 32 > fixture-password
export SFS_GUID="$guid"
expect <<'EXP'
set timeout 120
log_user 0
set pwfile [open fixture-password r]
set password [string trim [read $pwfile]]
close $pwfile
spawn ./start-cli -H http://127.0.0.1:48280 setup execute --guid $env(SFS_GUID) --hostname sfs-test-x86
expect "New Password:" { send -- "$password\r" } timeout { exit 1 }
expect {
  -re {(?i)(confirm|re(type|peat))[^:\r\n]*:} { send -- "$password\r"; exp_continue }
  eof { exit [lindex [wait] 3] }
  timeout { exit 1 }
}
EXP
for step in $(seq 1 40); do
  "${setup[@]}" setup status > setup-status.json
  if jq -e 'select(.status != "running") | .status' setup-status.json; then break; fi
  sleep 5
done
"${setup[@]}" setup complete > complete.json
jq -er .rootCa complete.json > root-ca.pem
printf '%s\n' '127.0.0.1 sfs-test-x86.local' | sudo tee -a /etc/hosts >/dev/null
"${setup[@]}" setup exit || true
sleep 12
printf 'eject -f osiso\nsystem_reset\n' | socat - UNIX-CONNECT:monitor >/dev/null
echo 'StartOS setup completed and was requested to boot from its VM data disk'
for step in $(seq 1 36); do
  if curl -sS --max-time 2 --cacert root-ca.pem https://sfs-test-x86.local:48443/ -o /dev/null; then break; fi
  sleep 5
done
curl -fsS --cacert root-ca.pem https://sfs-test-x86.local:48443/ -o /dev/null
echo 'The installed StartOS dashboard answers with its generated CA'
npm install --prefix "$GITHUB_WORKSPACE/qualification" --no-audit --no-fund playwright-core@1.66.1 nostr-tools@2.26.1
ssh-keygen -q -t ed25519 -N '' -C sfs-disposable-vm-qualification -f "$fixture/final-qualification-ssh"
export SFS_TRIAL="$fixture" SFS_BROWSER="$GITHUB_WORKSPACE/qualification/node_modules/playwright-core/index.mjs"
export SFS_ARTIFACT="$fixture/smartflowsocial-v1.0.2-test.1-x86_64.s9pk"
export CHROME_BIN="$(command -v google-chrome || command -v chromium)"
export SFS_ARCH=x86_64 SFS_HOST=sfs-test-x86.local
export SFS_FINAL="$fixture/smartflowsocial-v1.0.2_1-x86_64.s9pk" SFS_PUBLIC_KEY="$fixture/signing-public-key.pem"
export SFS_FINAL_SHA256=$(awk '$2=="smartflowsocial-v1.0.2_1-x86_64.s9pk" {print $1}' SHA256SUMS)
node "$GITHUB_WORKSPACE/qualification/sideload.mjs"
bash "$GITHUB_WORKSPACE/qualification/upgrade-and-publish.sh"
