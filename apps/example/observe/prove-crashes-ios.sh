#!/bin/sh
# Crash proof on the iOS simulator: example app → nitro-blocks-observe → local Nitro Cloud → dashboard.
#
# Builds Release A with source maps and nitro-blocks-observe pointed at a throwaway local Nitro Cloud,
# uploads A's map, and forces crashes through the example's crash lab (`-exampleCrash`):
# a React render failure (js_fatal) and a timer error (js_error) on the embedded bundle, then the
# same render failure and a launch failure on OTA update B (published with its map by
# `nitro-ship update`). Checks that each crash is attributed to the bundle that ran, symbolicated
# to src/crash-lab.ts and grouped, and that B's launch failure rolls B back. Then update C is applied
# in the same process (`applyNow`, the "Restart now" reload): the reloaded runtime is a new session
# of C and its error is attributed to C and symbolicated with C's map. MetricKit delivers no
# diagnostics on the simulator, so native crashes are covered by the unit tests and the Android proof.
# Restores every edited file and removes its servers, simulator and working files on exit.
set -eu

app="$(cd "$(dirname "$0")/.." && pwd)"
workspace="$(cd "$app/../.." && pwd)"
cloud="$workspace/apps/nitro-cloud"
worker="$workspace/packages/nitro-ota-server"
proof="$(mktemp -d "${TMPDIR:-/tmp}/nitro-crash-proof.XXXXXX")"
shots="${NITRO_CRASH_PROOF_SHOTS:-$proof/shots}"
ota_port="${NITRO_OTA_PROOF_PORT:-28765}"
cloud_port="${NITRO_CLOUD_PROOF_PORT:-28790}"
device="${NITRO_CLOUD_PROOF_DEVICE:-}"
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
  [ -f "$proof/ship-original" ] && cp "$proof/ship-original" "$ship_config"
  [ -f "$proof/crash-lab-original" ] && cp -p "$proof/crash-lab-original" "$app/src/crash-lab.ts"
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
  device="$(xcrun simctl create "Nitro crash proof" com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro com.apple.CoreSimulator.SimRuntime.iOS-26-5)"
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
  query "SELECT type, update_key, coalesce(detail, ''), COUNT(*) FROM events GROUP BY 1, 2, 3" >&2 || true
  query "SELECT kind, update_key, coalesce(exception_type, ''), coalesce(signal, ''), symbolicated, attributed, coalesce(message, ''), substr(frames, 1, 400) FROM crashes ORDER BY occurred_at" >&2 || true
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
maps="$proof/maps"
NITRO_UI_SOURCE_MAP_DIR="$maps" xcodebuild -project "$app/ios/NitroUI.xcodeproj" -scheme NitroUI -configuration Release \
  -destination "id=$device" -derivedDataPath "$derived" ARCHS=arm64 CODE_SIGNING_ALLOWED=NO \
  NITRO_OTA_TEST_PORT="$ota_port" NITRO_OBSERVE_TEST_ENDPOINT="http://127.0.0.1:$cloud_port" \
  NITRO_OBSERVE_TEST_KEY="$ingest_key" build > "$proof/build.log" 2>&1 || {
    grep -E 'error:|BUILD FAILED' "$proof/build.log" || tail -50 "$proof/build.log"
    exit 1
  }
product="$derived/Build/Products/Release-iphonesimulator/NitroUI.app"
jq -e '.testOnlyLoopback == true' "$product/nitro-observe.json" >/dev/null
fingerprint="$(jq -er .runtimeFingerprint "$product/nitro-ota.json")"
embedded_sha="$(shasum -a 256 "$product/main.hbc" | cut -d' ' -f1)"
[ -f "$maps/$embedded_sha.hbc.map" ] || { echo "The release build kept no source map for $embedded_sha" >&2; exit 1; }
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
(cd "$workspace" && bun "$app/observe/report-build.ts" "$app" "$proof/App.ipa" "$version" "$build") > "$proof/report.json"
build_id="$(jq -er .buildId "$proof/report.json")"
(cd "$workspace" && bun "$app/observe/upload-sourcemap.ts" "$app" "$maps" "$product/main.hbc" ios "$build_id") > "$proof/map-A.json"
wait_for "source map of the embedded bundle" "SELECT COUNT(*) FROM source_maps WHERE bundle_sha256 = '$embedded_sha'" 1

xcrun simctl install "$device" "$product"
launch() { xcrun simctl launch --terminate-running-process "$device" "$bundle_id" "$@" >/dev/null; }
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
# Runs the app once with a crash-lab argument, then relaunches it normally so the queue is sent.
crash() {
  launch -exampleCrash "$1"
  sleep "${2:-5}"
  launch
}
crashes() { echo "SELECT COUNT(*) FROM crashes WHERE kind = '$1' AND update_key = '$2' AND symbolicated = 1 AND frames LIKE '%src/crash-lab.ts%'"; }

launch
wait_for "embedded session of A with its device model" \
  "SELECT COUNT(*) FROM app_sessions WHERE bundle_source = 'embedded' AND device_model LIKE 'iPhone%,%'" 1

crash js-render
wait_for "A: render failure is a symbolicated js_fatal on the embedded bundle" "$(crashes js_fatal embedded)" 1
crash js-timer
wait_for "A: timer error is a symbolicated js_error on the embedded bundle" "$(crashes js_error embedded)" 1

# OTA update B: same code, published with its own source map.
id_b="$(publish B)"
b_sha="$(jq -er .result.bundle.sha256 "$proof/publish-B.json")"
wait_for "B's source map uploaded by nitro-ship update" \
  "SELECT COUNT(*) FROM source_maps WHERE bundle_sha256 = '$b_sha' AND update_id = '$id_b'" 1
launch
wait_for "B staged" "SELECT COUNT(*) FROM events WHERE update_key = '$id_b' AND type = 'ota_staged'" 1
launch
wait_for "session running B" "SELECT COUNT(*) FROM app_sessions WHERE bundle_source = 'ota' AND update_id = '$id_b'" 1

crash js-render
wait_for "B: render failure attributed to B and symbolicated with B's map" "$(crashes js_fatal "$id_b")" 1
wait_for "the render failure on A and on B share one group" \
  "SELECT COUNT(DISTINCT group_id) FROM crashes WHERE kind = 'js_fatal' AND exception_type = 'TypeError'" 1
# NitroOTA counts every launch until markReady and quarantines B after two unconfirmed ones. The
# render failure was one; the relaunch after it must confirm B before the launch failure runs.
wait_for "B confirmed again after its render failure" \
  "SELECT COUNT(*) FROM events WHERE update_key = '$id_b' AND type = 'ota_ready'" 2

crash js-launch 8
wait_for "B: launch failure is a js_fatal of B with the JavaScript stack" \
  "SELECT COUNT(*) FROM crashes WHERE kind = 'js_fatal' AND update_key = '$id_b' AND message LIKE '%launch failure before registerApp%' AND symbolicated = 1" 1
wait_for "B rolled back after its launch failure" \
  "SELECT COUNT(*) FROM events WHERE update_key = '$id_b' AND type = 'ota_rolled_back' AND detail = 'launch-failed'" 1
wait_for "crash-free sessions: B has crashed sessions" \
  "SELECT COUNT(DISTINCT session_id) FROM crashes WHERE update_key = '$id_b' AND fatal = 1 AND attributed = 1" 2

# Update C, applied in-process: the process starts on the embedded bundle, stages C and reloads.
# NitroOTA quarantined B's bundle, so C needs other bytes: its crash lab message names C.
cp -p "$app/src/crash-lab.ts" "$proof/crash-lab-original"
sed 's/error after an in-process reload"/error after an in-process reload into C"/' "$proof/crash-lab-original" > "$app/src/crash-lab.ts"
grep -q 'reload into C' "$app/src/crash-lab.ts"
id_c="$(publish C)"
cp -p "$proof/crash-lab-original" "$app/src/crash-lab.ts"
c_sha="$(jq -er .result.bundle.sha256 "$proof/publish-C.json")"
wait_for "C's source map uploaded by nitro-ship update" \
  "SELECT COUNT(*) FROM source_maps WHERE bundle_sha256 = '$c_sha' AND update_id = '$id_c'" 1
reload_started="$(date -u +%Y-%m-%dT%H:%M:%S)"
launch -exampleCrash ota-reload
sleep 12
relaunched="$(date -u +%Y-%m-%dT%H:%M:%S)"
launch
wait_for "C: the reloaded runtime's error is a symbolicated js_error of C" \
  "SELECT COUNT(*) FROM crashes WHERE kind = 'js_error' AND update_key = '$id_c' AND message LIKE '%after an in-process reload%' AND symbolicated = 1 AND bundle_sha256 = '$c_sha'" 1
# Both sessions of the reloading process started before the relaunch: one embedded, then C's, which
# is the session of the error.
wait_for "the in-process reload started a new session of C in the same process" \
  "SELECT (SELECT COUNT(*) FROM app_sessions WHERE bundle_source = 'embedded' AND started_at >= '$reload_started' AND started_at < '$relaunched')
     || ' ' || (SELECT COUNT(*) FROM app_sessions s JOIN crashes c ON c.session_id = s.id
       WHERE s.update_id = '$id_c' AND s.started_at >= '$reload_started' AND s.started_at < '$relaunched'
         AND c.message LIKE '%after an in-process reload%')" "1 1"

mkdir -p "$shots"
query "SELECT kind, update_key, coalesce(exception_type, ''), symbolicated, coalesce(message, ''), device_model, os_version FROM crashes ORDER BY occurred_at" > "$shots/crashes.txt"
query "SELECT frames FROM crashes WHERE kind = 'js_fatal' AND update_key = '$id_b' ORDER BY occurred_at LIMIT 1" > "$shots/b-render-frames.json"
render_group="$(query "SELECT app_id || '-' || group_id FROM crashes WHERE kind = 'js_fatal' AND exception_type = 'TypeError' LIMIT 1")"
launch_group="$(query "SELECT app_id || '-' || group_id FROM crashes WHERE message LIKE '%launch failure%' LIMIT 1")"

if command -v agent-browser >/dev/null 2>&1; then
  browser="$(agent-browser session id --scope worktree --prefix crash-proof)"
  base="http://127.0.0.1:$cloud_port"
  shot() {
    agent-browser --session "$browser" open "$base$1" >/dev/null
    agent-browser --session "$browser" wait --load networkidle >/dev/null 2>&1 || sleep 2
    agent-browser --session "$browser" screenshot --full "$shots/ios-$2.png" >/dev/null
    echo "Screenshot ios-$2.png"
  }
  agent-browser --session "$browser" set viewport 1440 1000 >/dev/null 2>&1 || true
  agent-browser --session "$browser" open "$base/auth/dev-login?returnTo=/projects/$project_id" >/dev/null
  shot "/projects/$project_id/crashes" crashes
  shot "/projects/$project_id/crashes/$render_group" render-failure
  shot "/projects/$project_id/crashes/$launch_group" launch-failure
  shot "/projects/$project_id/updates/$id_b" update-b
fi
echo "Crash proof passed: js_fatal and js_error on A, js_fatal on B, B's launch failure symbolicated and rolled back, C's error after an in-process reload attributed to C"
echo "Artifacts in $shots"
