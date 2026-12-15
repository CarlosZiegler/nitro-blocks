#!/bin/sh
# Release proof on the iOS simulator: example app → nitro-blocks-observe → local Nitro Cloud → dashboard.
#
# Builds Release A with nitro-blocks-observe pointed at a throwaway local Nitro Cloud, reports the build
# through nitro-ship's Cloud reporter, publishes B and a failing C with `nitro-ship update`, and
# checks that the Cloud records the sessions, the OTA funnel (offered → staged → executed →
# confirmed) and C's launch failure and rollback, attributed to C after the app returns to B.
# Restores every edited file and removes its servers, simulator and working files on exit.
set -eu

app="$(cd "$(dirname "$0")/.." && pwd)"
workspace="$(cd "$app/../.." && pwd)"
cloud="$workspace/apps/nitro-cloud"
worker="$workspace/packages/nitro-ota-server"
proof="$(mktemp -d "${TMPDIR:-/tmp}/nitro-cloud-proof.XXXXXX")"
shots="${NITRO_CLOUD_PROOF_SHOTS:-$proof/shots}"
ota_port="${NITRO_OTA_PROOF_PORT:-28765}"
cloud_port="${NITRO_CLOUD_PROOF_PORT:-28790}"
device="${NITRO_CLOUD_PROOF_DEVICE:-}"
source="$app/src/screens/CatalogScreen.tsx"
entry="$app/src/index.tsx"
ship_config="$app/nitro-ship.json"
registry_dir="$app/.nitro-ship/ota-registry"
registry="$registry_dir/development.json"
dev_vars="$cloud/.dev.vars"
bundle_id="${NITROUI_APP_ID:-com.example.nitroui}"
ota_server=""
cloud_server=""
own_device=""
browser=""

stop() {
  if [ -n "$1" ]; then
    kill "$1" 2>/dev/null || true
    wait "$1" 2>/dev/null || true
  fi
}
cleanup() {
  status=$?
  [ -f "$proof/source-original" ] && cp "$proof/source-original" "$source"
  [ -f "$proof/entry-original" ] && cp "$proof/entry-original" "$entry"
  [ -f "$proof/ship-original" ] && cp "$proof/ship-original" "$ship_config"
  if [ -f "$proof/registry-original" ]; then
    cp -p "$proof/registry-original" "$registry"
  elif [ -f "$proof/registry-created" ]; then
    rm -f "$registry"
    rmdir "$registry_dir" 2>/dev/null || true
  fi
  rm -rf "$app/.nitro-ship/cloud-outbox"
  rmdir "$app/.nitro-ship" 2>/dev/null || true
  if [ -f "$proof/dev-vars-original" ]; then
    cp -p "$proof/dev-vars-original" "$dev_vars"
  elif [ -f "$proof/dev-vars-created" ]; then
    rm -f "$dev_vars"
  fi
  [ -n "$browser" ] && agent-browser --session "$browser" close >/dev/null 2>&1 || true
  stop "$cloud_server"
  stop "$ota_server"
  if [ -n "$own_device" ]; then
    xcrun simctl shutdown "$own_device" 2>/dev/null || true
    xcrun simctl delete "$own_device" 2>/dev/null || true
  fi
  if [ "$status" -ne 0 ] && [ -f "$proof/cloud.log" ]; then tail -40 "$proof/cloud.log" >&2; fi
  rm -rf "$proof"
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM

random() { LC_ALL=C tr -dc 'a-z0-9' < /dev/urandom | head -c "$1"; }
sha256() { printf '%s' "$1" | shasum -a 256 | cut -d' ' -f1; }

if [ -z "$device" ]; then
  device="$(xcrun simctl create "Nitro Cloud proof" com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro com.apple.CoreSimulator.SimRuntime.iOS-26-5)"
  own_device="$device"
fi
xcrun simctl bootstatus "$device" -b > "$proof/boot.log" 2>&1 || { cat "$proof/boot.log"; exit 1; }
if xcrun simctl get_app_container "$device" "$bundle_id" >/dev/null 2>&1; then
  echo "Use a dedicated simulator without the example installed" >&2
  exit 1
fi

# Throwaway credentials for this run only. None of them is printed.
admin_token="$(openssl rand -hex 32)"
cloud_token="nct_$(random 40)"
ingest_key="nik_$(random 24)"
project_id="prj_$(random 16)"
app_row="app_$(random 16)"
state="$proof/cloud-state"
now="$(date -u +%Y-%m-%dT%H:%M:%S.000Z)"

# Local Nitro Cloud: schema, one project with the iOS app and an API token.
(
  cd "$cloud"
  export WRANGLER_SEND_METRICS=false
  node node_modules/wrangler/bin/wrangler.js d1 migrations apply DB --local --persist-to "$state" > "$proof/migrate.log" 2>&1
  node node_modules/wrangler/bin/wrangler.js d1 execute DB --local --persist-to "$state" --command "
    INSERT INTO organizations (id, name, created_at) VALUES ('org_$(random 16)', 'Proof', '$now');
    INSERT INTO projects (id, org_id, slug, name, created_at) SELECT '$project_id', id, 'nitroui-example', 'NitroUI Example', '$now' FROM organizations;
    INSERT INTO apps (id, project_id, platform, bundle_id, ingest_key, ota_server, ota_channels, created_at)
      VALUES ('$app_row', '$project_id', 'ios', '$bundle_id', '$ingest_key', 'http://127.0.0.1:$ota_port', '[\"production\"]', '$now');
    INSERT INTO api_tokens (id, project_id, name, token_hash, prefix, scopes, created_at)
      VALUES ('tok_$(random 16)', '$project_id', 'proof', '$(sha256 "$cloud_token")', '$(printf '%s' "$cloud_token" | head -c 10)', 'builds:write updates:write read', '$now');
  " > "$proof/seed.log" 2>&1
) || { cat "$proof/migrate.log" "$proof/seed.log" >&2; exit 1; }
resolve_cloud_db() { find "$state" -path '*D1DatabaseObject*' -name '*.sqlite' ! -name metadata.sqlite | head -1; }
query() {
  cloud_db="$(resolve_cloud_db)"
  [ -n "$cloud_db" ] || { echo "cloud db missing under $state" >&2; return 1; }
  # sqlite3 -readonly refuses an open DB when Miniflare is holding its WAL.
  sqlite3 -cmd ".timeout 5000" "$cloud_db" "$1"
}
wait_for() {
  description="$1"
  sql="$2"
  expected="$3"
  for attempt in $(seq 1 45); do
    if [ "$(query "$sql" 2>/dev/null || true)" = "$expected" ]; then
      echo "Cloud: $description"
      return
    fi
    sleep 1
  done
  echo "Cloud never showed: $description (expected $expected, got $(query "$sql" 2>&1 || true))" >&2
  query "SELECT bundle_source, coalesce(update_id, ''), started_at FROM app_sessions ORDER BY started_at" >&2 || true
  return 1
}

if [ -f "$dev_vars" ]; then cp -p "$dev_vars" "$proof/dev-vars-original"; else touch "$proof/dev-vars-created"; fi
umask 077
printf 'INSTALL_HASH_SALT=%s\nDEV_LOGIN=1\nOTA_ADMIN_TOKEN=%s\n' "$(openssl rand -hex 24)" "$admin_token" > "$dev_vars"
umask 022

key_fixture="$workspace/packages/nitro-blocks-ota/spec/test-vectors/test-key.json"
install -m 600 "$key_fixture" "$proof/test-key.json"
public_keys="$(jq -c '{(.keyId): .publicKeyBase64url}' "$key_fixture")"
(
  cd "$worker"
  export WRANGLER_SEND_METRICS=false
  exec node node_modules/wrangler/bin/wrangler.js dev --local --ip 127.0.0.1 --port "$ota_port" \
    --persist-to "$proof/ota-state" --show-interactive-dev-session=false \
    --var "ADMIN_TOKEN:$admin_token" --var "TRUSTED_PUBLIC_KEYS:$public_keys"
) > "$proof/ota.log" 2>&1 &
ota_server=$!
(
  cd "$cloud"
  export WRANGLER_SEND_METRICS=false NITRO_CLOUD_STATE="$state"
  exec node node_modules/vite/bin/vite.js dev --host 127.0.0.1 --port "$cloud_port" --strictPort
) > "$proof/cloud.log" 2>&1 &
cloud_server=$!
for attempt in $(seq 1 60); do
  kill -0 "$cloud_server" 2>/dev/null || { cat "$proof/cloud.log"; exit 1; }
  [ "$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$cloud_port/healthz" || true)" = 200 ] && break
  sleep 1
done
echo "Nitro Cloud is running on 127.0.0.1:$cloud_port"

derived="${NITRO_CLOUD_PROOF_DERIVED:-$proof/DerivedData}"
xcodebuild -project "$app/ios/NitroUI.xcodeproj" -scheme NitroUI -configuration Release \
  -destination "id=$device" -derivedDataPath "$derived" ARCHS=arm64 CODE_SIGNING_ALLOWED=NO \
  NITRO_OTA_TEST_PORT="$ota_port" NITRO_OBSERVE_TEST_ENDPOINT="http://127.0.0.1:$cloud_port" \
  NITRO_OBSERVE_TEST_KEY="$ingest_key" build > "$proof/build.log" 2>&1 || {
    grep -E 'error:|BUILD FAILED' "$proof/build.log" || tail -50 "$proof/build.log"
    exit 1
  }
product="$derived/Build/Products/Release-iphonesimulator/NitroUI.app"
jq -e '.testOnlyLoopback == true' "$product/nitro-observe.json" >/dev/null
fingerprint="$(jq -er .runtimeFingerprint "$product/nitro-ota.json")"
mkdir -p "$proof/Payload/NitroUI.app"
cp "$product/nitro-ota.json" "$product/main.hbc" "$proof/Payload/NitroUI.app/"
(cd "$proof" && zip -q App.ipa Payload/NitroUI.app/nitro-ota.json Payload/NitroUI.app/main.hbc)

# nitro-ship reports to this Cloud for the rest of the run.
cp -p "$ship_config" "$proof/ship-original"
jq --arg url "http://127.0.0.1:$cloud_port" --arg project "$project_id" \
  '.cloud = { url: $url, projectId: $project }' "$proof/ship-original" > "$ship_config"
if [ -f "$registry" ]; then cp -p "$registry" "$proof/registry-original"; else touch "$proof/registry-created"; fi
export NITRO_CLOUD_TOKEN="$cloud_token"

version="$(plutil -extract CFBundleShortVersionString raw "$product/Info.plist")"
build="$(plutil -extract CFBundleVersion raw "$product/Info.plist")"
# Records the store build like `nitro-ship build` and reports it through the same Cloud reporter.
(cd "$workspace" && bun "$app/observe/report-build.ts" "$app" "$proof/App.ipa" "$version" "$build") > "$proof/report.json"
build_id="$(jq -er .buildId "$proof/report.json")"
wait_for "build $build_id recorded with its runtime fingerprint" \
  "SELECT status || ':' || runtime_fingerprint FROM builds WHERE id = '$build_id'" "succeeded:$fingerprint"

xcrun simctl install "$device" "$product"
launch() { xcrun simctl launch --terminate-running-process "$device" "$bundle_id" >/dev/null; }
publish() {
  (
    cd "$app"
    export NITRO_OTA_KEY_FILE="$proof/test-key.json" NITRO_OTA_ADMIN_TOKEN="$admin_token"
    pnpm exec nitro-ship update --profile development --platform ios --channel production \
      --key-id "$(jq -er .keyId "$proof/test-key.json")" --rollout 100 --fingerprint "$fingerprint" \
      --server "http://127.0.0.1:$ota_port" --json
  ) > "$proof/publish-$1.json" || { cat "$proof/publish-$1.json" >&2; return 1; }
  jq -er 'select(.result.uploaded) | .result.updateId' "$proof/publish-$1.json"
}
sessions() { echo "SELECT COUNT(*) FROM app_sessions WHERE bundle_source = '$1' AND coalesce(update_id, '') = '$2'"; }
installs() { echo "SELECT COUNT(DISTINCT install_hash) FROM events WHERE update_key = '$1' AND type = '$2'"; }

launch
wait_for "embedded session of A" "$(sessions embedded '')" 1

cp "$source" "$proof/source-original"
cp "$entry" "$proof/entry-original"
python3 - "$source" <<'PY'
from pathlib import Path
import sys
path = Path(sys.argv[1])
source = path.read_text()
original = 'title: "Nitro Blocks"'
if source.count(original) != 1:
    raise SystemExit("Expected the example catalog title once")
path.write_text(source.replace(original, 'title: "Nitro Blocks OTA B"'))
PY
id_b="$(publish B)"
wait_for "update B reported by nitro-ship" "SELECT source || ':' || sequence FROM updates WHERE id = '$id_b'" "ship:1"
launch
wait_for "B offered" "$(installs "$id_b" ota_offered)" 1
wait_for "B staged" "$(installs "$id_b" ota_staged)" 1
launch
wait_for "B executed" "$(installs "$id_b" ota_executed)" 1
wait_for "B confirmed" "$(installs "$id_b" ota_ready)" 1
wait_for "session running B" "$(sessions ota "$id_b")" 1

python3 - "$entry" <<'PY'
from pathlib import Path
import sys
path = Path(sys.argv[1])
source = path.read_text()
start = "registerApp(App);"
if source.count(start) != 1:
    raise SystemExit("Expected the NitroUI registration call once")
path.write_text(source.replace(start, 'if (Date.now() > 0) throw new Error("Nitro Cloud proof: C failed before root registration");\n' + start))
PY
id_c="$(publish C)"
cp "$proof/source-original" "$source"
cp "$proof/entry-original" "$entry"
rm "$proof/source-original" "$proof/entry-original"
launch
wait_for "C staged" "$(installs "$id_c" ota_staged)" 1
log_start="$(date '+%Y-%m-%d %H:%M:%S')"
launch
sleep 6
# The failed process may not live long enough to upload; the next launch (back on B) sends it.
launch
wait_for "C launch failure attributed to C" "$(installs "$id_c" launch_failed)" 1
wait_for "C rolled back (launch-failed)" \
  "SELECT COUNT(*) FROM events WHERE update_key = '$id_c' AND type = 'ota_rolled_back' AND detail = 'launch-failed'" 1
wait_for "a later session runs B again" \
  "SELECT bundle_source || ':' || coalesce(update_id, '') FROM app_sessions ORDER BY started_at DESC LIMIT 1" \
  "ota:$id_b"

# Raw Release stack of C's JavaScript error, for the symbolication finding.
xcrun simctl spawn "$device" log show --start "$log_start" --style compact \
  --predicate 'process == "NitroUI"' > "$proof/c-launch.log" 2>/dev/null || true
mkdir -p "$shots"
grep -n -A25 'Nitro Cloud proof: C failed' "$proof/c-launch.log" > "$shots/c-raw-stack.txt" || true
cp "$proof/publish-C.json" "$shots/c-publish.json" 2>/dev/null || true

# Channel state from the OTA Worker (the cron does the same every 15 minutes in production).
status="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$cloud_port/cdn-cgi/handler/scheduled?cron=*/15+*+*+*+*" || true)"
echo "Scheduled handler answered $status"
wait_for "channel synced at sequence 2" "SELECT sequence FROM channel_states WHERE app_id = '$app_row' AND channel = 'production'" 2

if command -v agent-browser >/dev/null 2>&1; then
  browser="$(agent-browser session id --scope worktree --prefix cloud-proof)"
  base="http://127.0.0.1:$cloud_port"
  shot() {
    agent-browser --session "$browser" open "$base$1" >/dev/null
    agent-browser --session "$browser" wait --load networkidle >/dev/null 2>&1 || sleep 2
    agent-browser --session "$browser" screenshot --full "$shots/cloud-$2.png" >/dev/null
    echo "Screenshot cloud-$2.png"
  }
  agent-browser --session "$browser" set viewport 1440 1000 >/dev/null 2>&1 || true
  agent-browser --session "$browser" open "$base/auth/dev-login?returnTo=/projects/$project_id" >/dev/null
  shot "/projects/$project_id" overview
  shot "/projects/$project_id/builds" builds
  shot "/projects/$project_id/builds/$build_id" build-detail
  shot "/projects/$project_id/updates" updates
  shot "/projects/$project_id/updates/$id_b" update-b-funnel
  shot "/projects/$project_id/updates/$id_c" update-c-failure
  shot "/projects/$project_id/health" launch-health
  shot "/projects/$project_id/settings" settings
fi

query "SELECT type, update_key, coalesce(detail, ''), COUNT(*) FROM events GROUP BY type, update_key, detail ORDER BY type" > "$shots/cloud-events.txt"
echo "Cloud proof passed: A embedded, B offered/staged/executed/confirmed, C failed before JS and rolled back to B"
echo "Artifacts in $shots"
