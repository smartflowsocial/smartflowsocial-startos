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
source_commit=106e2495a879cb8cd82a03dbebbb25d0ffcf0fdb
health() {
  curl --noproxy '*' -fsS --max-time 4 --cacert root-ca.pem --resolve "$SFS_HOST:$SFS_APP_PORT:127.0.0.1" \
    -H 'Accept: application/json' "https://$SFS_HOST:$SFS_APP_PORT/healthcheck" |
    jq -e --arg source "$source_commit" 'select(.status=="ok" and .deploymentMode=="self-hosted" and .sourceCommit==$source)'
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
backup_report() {
  guest 'start-cli backup history list --limit 4 --format json' |
    jq -e --arg target "$target" --arg previous "$prior_backup" '.runs[] |
      select(.targetId == $target and .id != $previous and .completedAt != null) |
      .report | select(.server.error == null and (.packages.smartflowsocial | type == "object" and .error == null))' >/dev/null
}
settled_stop() {
  guest 'start-cli db dump --include /packageData/smartflowsocial/statusInfo --format json' |
    jq -e '.value.packageData.smartflowsocial.statusInfo | .desired.main == "stopped" and .started == null and .error == null' >/dev/null
}
backup() {
  browser stop
  wait_for 20 settled_stop
  prior_backup=$(guest 'start-cli backup history list --limit 1 --format json' | jq -r '.runs[0].id // ""')
  guest "start-cli backup create --package-ids smartflowsocial '$target' '$(cat fixture-password)'" >/dev/null
  if ! wait_for 25 backup_report; then
    guest 'start-cli backup history list --limit 1 --format json' | jq '.runs[0].report'
    return 1
  fi
}
absent_app() {
  guest 'start-cli package list --format json' |
    jq -e 'all(.[]; .id != "smartflowsocial")' >/dev/null
}
ready_app() {
  bind_app && health
}
measure() {
  guest 'start-cli package stats --format json; free -m; top -bn2 -d 0.5 | grep -E "%Cpu|Cpu\(s\)" | tail -1' |
    sed -E 's/"container_id":"[^"]+",//'
}

verify_relay_delivery() {
  local relay_pid
  fixture relay > relay-events.log 2>&1 &
  relay_pid=$!
  published() { fixture published > published.json 2>/dev/null; }
  wait_for 125 published
  sleep 5
  fixture finish >/dev/null
  wait "$relay_pid"
  jq -r '.items[].event' published.json | sort > expected-events
  awk '/^EVENT [0-9a-f]{64}$/ {print $2}' relay-events.log | sort > received-events
  cmp expected-events received-events
  browser published
}

# Require the dedicated offline fixture, never a personal device.
test "$SFS_HOST" = sfs-test-arm.local || test "$SFS_HOST" = sfs-test-x86.local
test "$(guest hostname)" = "${SFS_HOST%.local}"
test "$(guest uname -m)" = "$SFS_ARCH"
test "$(guest 'start-cli package installed-version smartflowsocial --format json' | jq -r .)" = 1.0.7:0
[[ "$SFS_FINAL_SHA256" =~ ^[a-f0-9]{64}$ ]]
test -f publishing-key || openssl rand -hex 32 > publishing-key
test -f fixture-password
copy "$root/scheduled-fixture.mjs" /tmp/sfs-scheduled-fixture.mjs
copy "$SFS_FINAL" /tmp/sfs-final-revision.s9pk
test "$(guest 'sha256sum /tmp/sfs-final-revision.s9pk' | awk '{print $1}')" = "$SFS_FINAL_SHA256"
if guest 'start-cli server trusted-keys list --format json' |
    jq -e 'any(.[]; .name == "SmartFlowSocial")' >/dev/null; then
  cmp <(guest 'start-cli server trusted-keys list --format json' |
    jq -jr '.[] | select(.name == "SmartFlowSocial") | .publicKey' |
    openssl base64 -d -A) <(openssl pkey -pubin -in "$SFS_PUBLIC_KEY" -outform DER)
else
  guest "start-cli server trusted-keys add --name SmartFlowSocial -- '$(cat "$SFS_PUBLIC_KEY")'" >/dev/null
fi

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
browser session
SFS_CONFIG_PRIVATE=1 browser configure
wait_for 30 worker_ready
export SFS_BACKUP_NAME="SFS-release-qualification-$(date +%s)"
guest "start-cli backup target create '$SFS_BACKUP_NAME' local" >/dev/null
target=$(guest 'start-cli backup target list --format json' |
  jq -er --arg name "$SFS_BACKUP_NAME" 'to_entries[] | select(.value.name==$name) | .key')
due=$(node -p 'Date.now()+360000')
fixture seed "$due" > pending-before.json
backup
echo 'Native backup of v1.0.7:0 with a legacy wallet record and pending jobs completed.'
guest 'start-cli package install --sideload /tmp/sfs-final-revision.s9pk'
test "$(guest 'start-cli package installed-version smartflowsocial --format json' | jq -r .)" = 1.0.9:0
source_commit=$SFS_V109_SOURCE
echo 'StartOS accepted the upgrade under the trusted project key.'
guest 'start-cli package start smartflowsocial'
wait_for 30 worker_ready
SFS_CONFIG_EXPECT=1 SFS_CONFIG_PRIVATE=1 browser configure
wait_for 30 worker_ready
wait_for 20 ready_app >/dev/null
fixture pending > pending-after.json
cmp pending-before.json pending-after.json
fixture wallet-apply | jq -e '.migrated == 1 and .changed == 0 and .unreadable == 0'
fixture wallet-verify | jq -e '.current == 1 and .pending == 0 and .unreadable == 0'
echo 'The migration authenticated the wallet fixture and preserved the draft, queue, template and signed events.'
browser session
echo 'Previously verified browser session survived the upgrade.'
browser signin
node "$root/remote-signer.mjs"
verify_relay_delivery
echo 'Both pending signed events survived the upgrade and reached the isolated relay once.'
backup
echo 'Native backup of the upgraded package completed.'
guest 'start-cli package uninstall smartflowsocial'
browser restore
test "$(guest 'start-cli package installed-version smartflowsocial --format json' | jq -r .)" = 1.0.9:0
guest 'start-cli package start smartflowsocial'
wait_for 30 worker_ready
wait_for 20 ready_app >/dev/null
fixture published > restored.json
cmp published.json restored.json
fixture wallet-verify | jq -e '.current == 1 and .pending == 0 and .unreadable == 0'
browser published
echo 'The patched native backup restored the published events, draft, queue, template, installation secrets, Redis data and verified session.'

# Reinstall only in the isolated guest after verifying the restored package.
browser stop
wait_for 20 settled_stop
guest 'start-cli package uninstall smartflowsocial'
wait_for 20 absent_app
guest 'start-cli package install --sideload /tmp/sfs-final-revision.s9pk'
test "$(guest 'start-cli package installed-version smartflowsocial --format json' | jq -r .)" = 1.0.9:0
guest 'start-cli package start smartflowsocial'
wait_for 30 worker_ready
wait_for 20 ready_app
guest 'start-cli package exec --name app-sub smartflowsocial wget -q -O /dev/null http://127.0.0.1:3011/healthcheck'
browser signin
guest 'start-cli package exec --name app-sub --user root smartflowsocial node -e '\''const fs = require("node:fs");
const users = {};
for (const pid of fs.readdirSync("/proc").filter((entry) => /^\d+$/.test(entry))) {
  try {
    const script = fs.readFileSync("/proc/" + pid + "/cmdline", "utf8").split("\0")[1];
    if (script !== "./build/server.js" && script !== "./build/worker.js") continue;
    const status = fs.readFileSync("/proc/" + pid + "/status", "utf8");
    users[script] = Number(status.match(/^Uid:\s+(\d+)/m)?.[1]);
  } catch {}
}
if (!(users["./build/server.js"] > 0 && users["./build/worker.js"] > 0)) process.exit(1);'\'''
echo 'The trusted candidate also passed fresh installation, readiness and authentication.'
echo 'The native app container uses an unprivileged user.'
