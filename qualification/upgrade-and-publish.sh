#!/usr/bin/env bash
set -euo pipefail

root=$(cd "$(dirname "$0")" && pwd)
cd "$SFS_TRIAL"
umask 077
ident=./final-qualification-ssh
hostkey=./final-qualification-known-hosts
ssh_options=(-F /dev/null -i "$ident" -o IdentitiesOnly=yes -o BatchMode=yes
  -o UserKnownHostsFile="$hostkey" -o StrictHostKeyChecking=accept-new -o ConnectTimeout=5)
guest() { ssh "${ssh_options[@]}" -p 48222 start9@127.0.0.1 "$@"; }
copy() { scp "${ssh_options[@]}" -P 48222 "$1" "start9@127.0.0.1:$2"; }
browser() { SFS_PHASE="$1" node "$root/browser-checks.mjs"; }
monitor() {
  if command -v socat >/dev/null; then socat - "UNIX-CONNECT:$SFS_TRIAL/monitor"
  else nc -w 2 -U "$SFS_TRIAL/monitor"
  fi
}
bind_app() {
  SFS_APP_PORT=$(guest 'start-cli package host smartflowsocial binding web list' | awk '$2==3000 {print $8}')
  test "$SFS_APP_PORT" -gt 1024
  export SFS_APP_PORT
  if ! curl --noproxy '*' -fsS --max-time 2 --cacert root-ca.pem --resolve "$SFS_HOST:$SFS_APP_PORT:127.0.0.1" \
      "https://$SFS_HOST:$SFS_APP_PORT/healthcheck" >/dev/null 2>&1; then
    printf 'hostfwd_add vmnet tcp:127.0.0.1:%s-:%s\n' "$SFS_APP_PORT" "$SFS_APP_PORT" | monitor >/dev/null
  fi
}
health() {
  curl --noproxy '*' -fsS --max-time 4 --cacert root-ca.pem --resolve "$SFS_HOST:$SFS_APP_PORT:127.0.0.1" \
    -H 'Accept: application/json' "https://$SFS_HOST:$SFS_APP_PORT/healthcheck" |
    jq -e 'select(.status=="ok" and .deploymentMode=="self-hosted" and .sourceCommit=="6eb5d80ec54dba1a2d8e576806ac49ac46620fd5")'
}
worker_ready() {
  guest 'start-cli package exec --name app-sub smartflowsocial node -e '\''const f=require("node:fs"); for (const p of f.readdirSync("/proc").filter(p=>/^\d+$/.test(p))) try {if (!f.readFileSync("/proc/"+p+"/cmdline","utf8").split("\0").includes("./build/worker.js")) continue; const e=f.readFileSync("/proc/"+p+"/environ","utf8").split("\0").find(e=>e.startsWith("METRICS_TOKEN=")); fetch("http://127.0.0.1:3011/metrics",{headers:{authorization:"Bearer "+e.slice(14)}}).then(r=>process.exit(r.ok?0:1),()=>process.exit(1));returnHere=true; break;}catch{}; if(typeof returnHere==="undefined")process.exit(1) '\''' >/dev/null 2>&1
}
wait_for() {
  local limit=$1
  shift
  local attempt
  for ((attempt=0;attempt<limit;attempt++)); do
    if "$@"; then return 0; fi
    sleep 3
  done
  return 1
}
fixture() {
  guest "start-cli package exec --name app-sub --timeout-secs 320 --stdin \"\$(cat /tmp/sfs-scheduled-fixture.mjs)\" smartflowsocial node --input-type=module - $1 $(cat publishing-key) ${2:-0}"
}
backup() {
  guest "start-cli backup create --package-ids smartflowsocial '$target' '$(cat fixture-password)'" >/dev/null
}
measure() {
  guest 'start-cli package stats --format json; free -m; top -bn2 -d 0.5 | grep -E "%Cpu|Cpu\(s\)" | tail -1' |
    sed -E 's/"container_id":"[^"]+",//'
}

# Require the dedicated offline fixture, never a personal device.
test "$SFS_HOST" = sfs-test-arm.local || test "$SFS_HOST" = sfs-test-x86.local
test "$(guest hostname)" = "${SFS_HOST%.local}"
test "$(guest uname -m)" = "$SFS_ARCH"
test "$(guest 'start-cli package installed-version smartflowsocial --format json' | jq -r .)" = 1.0.2:0
test -f publishing-key || openssl rand -hex 32 > publishing-key
test -f fixture-password
copy "$root/scheduled-fixture.mjs" /tmp/sfs-scheduled-fixture.mjs
copy "$SFS_FINAL" /tmp/sfs-final-revision.s9pk
test "$(guest 'sha256sum /tmp/sfs-final-revision.s9pk' | awk '{print $1}')" = "$SFS_FINAL_SHA256"
guest "start-cli server trusted-keys add --name SmartFlowSocial -- '$(cat "$SFS_PUBLIC_KEY")'" >/dev/null

bind_app
wait_for 20 health > /dev/null
for guest_port in 5432 6379 3010 3011; do
  port=$((40000+guest_port))
  printf 'hostfwd_add vmnet tcp:127.0.0.1:%s-:%s\n' "$port" "$guest_port" | monitor >/dev/null
  # This checks the guest's LAN interface. Service loopback remains usable inside the package.
  code=$(curl -sS --noproxy '*' --max-time 2 -o /dev/null -w '%{http_code}' "http://127.0.0.1:$port/" 2>/dev/null || true)
  printf 'hostfwd_remove vmnet tcp:127.0.0.1:%s\n' "$port" | monitor >/dev/null
  test "$code" = 000
done
echo 'Trusted application HTTPS and private port probes passed.'
browser signin
if test "$SFS_ARCH" = x86_64; then node "$root/remote-signer.mjs"; fi

echo 'Idle service and whole-guest sample'
measure
browser configure
wait_for 30 worker_ready
guest 'start-cli backup target create SFS-final-qualification local' >/dev/null
target=$(guest 'start-cli backup target list --format json' | jq -er 'to_entries[] | select(.value.name=="SFS-final-qualification") | .key')
due=$(node -p 'Date.now()+150000')
fixture seed "$due" > pending-before.json
backup
echo 'Native backup of the preview with pending jobs completed.'
guest 'start-cli package install --sideload /tmp/sfs-final-revision.s9pk'
test "$(guest 'start-cli package installed-version smartflowsocial --format json' | jq -r .)" = 1.0.2:1
guest 'start-cli package start smartflowsocial'
bind_app
wait_for 30 health >/dev/null
wait_for 30 worker_ready
SFS_CONFIG_EXPECT=1 SFS_CONFIG_PRIVATE=1 browser configure
wait_for 30 worker_ready
fixture pending > pending-after.json
cmp pending-before.json pending-after.json
browser session
guest 'start-cli package logs smartflowsocial --limit 130' | grep -m1 'No pending migrations to apply' >/dev/null
fixture relay > relay-events.log 2>&1 &
relay_pid=$!
echo 'Service and guest sample while scheduled publishing is pending'
measure
published() { fixture published > published.json 2>/dev/null; }
wait_for 80 published
sleep 5
fixture finish >/dev/null
wait "$relay_pid"
jq -r '.items[].event' published.json | sort > expected-events
awk '/^EVENT [0-9a-f]{64}$/ {print $2}' relay-events.log | sort > received-events
cmp expected-events received-events
browser published
echo 'Both pending signed events survived the upgrade and reached the isolated relay once.'
backup
echo 'Native backup of the upgraded package completed.'
guest 'start-cli package stop smartflowsocial'
guest 'start-cli package uninstall smartflowsocial'
sfs_pass=$(cat fixture-password)
SSH_ID="$ident" SSH_HOSTKEY="$hostkey" BACKUP_TARGET="$target" FIXTURE_PASSWORD="$sfs_pass" expect <<'EXP'
set timeout 160
log_user 0
spawn ssh -tt -F /dev/null -i $env(SSH_ID) -o IdentitiesOnly=yes -o BatchMode=yes -o UserKnownHostsFile=$env(SSH_HOSTKEY) -o StrictHostKeyChecking=yes -p 48222 start9@127.0.0.1 start-cli package backup restore $env(BACKUP_TARGET) smartflowsocial
expect {
  -re {(?i)password[^\r\n]*:} { send -- "$env(FIXTURE_PASSWORD)\r"; exp_continue }
  eof { exit [lindex [wait] 3] }
  timeout { exit 1 }
}
EXP
test "$(guest 'start-cli package installed-version smartflowsocial --format json' | jq -r .)" = 1.0.2:1
guest 'start-cli package start smartflowsocial'
bind_app
wait_for 30 health >/dev/null
wait_for 30 worker_ready
fixture published > restored.json
cmp published.json restored.json
browser published
echo 'Backup restoration preserved the published events, draft, queue, template, installation secrets, and signed session.'
