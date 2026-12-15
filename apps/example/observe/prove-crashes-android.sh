#!/bin/sh
# Crash proof on the Android emulator: example app → nitro-blocks-observe → local Nitro Cloud → dashboard.
#
# Builds an arm64 Release APK with source maps and nitro-blocks-observe pointed at a throwaway local Nitro
# Cloud, uploads the bundle's map, and forces crashes through the example's crash lab
# (`--es exampleCrash …`): an uncaught JVM exception, a native SIGSEGV (ApplicationExitInfo
# tombstone), a React render failure (js_fatal) and a launch failure. Checks that each crash is
# attributed to its session, that the JavaScript ones are symbolicated to src/crash-lab.ts, and
# that the launch failure is counted once. Removes its servers, emulator and working files on exit.
set -eu

app="$(cd "$(dirname "$0")/.." && pwd)"
workspace="$(cd "$app/../.." && pwd)"
cloud="$workspace/apps/nitro-cloud"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
adb="$ANDROID_HOME/platform-tools/adb"
emulator="$ANDROID_HOME/emulator/emulator"
avd=Pixel_7a
proof="$(mktemp -d "${TMPDIR:-/tmp}/nitro-crash-android.XXXXXX")"
shots="${NITRO_CRASH_PROOF_SHOTS:-$proof/shots}"
cloud_port="${NITRO_CLOUD_PROOF_PORT:-28791}"
ota_port="${NITRO_OTA_PROOF_PORT:-28766}"
ship_config="$app/nitro-ship.json"
dev_vars="$cloud/.dev.vars"
bundle_id="${NITROUI_APP_ID:-com.example.nitroui}"
component="$bundle_id/.MainActivity"
cloud_server=""
device=""
emulator_pid=""
installed=""
browser=""

on_device() {
  "$adb" -s "$device" "$@"
}
stop() {
  if [ -n "$1" ]; then
    kill "$1" 2>/dev/null || true
    wait "$1" 2>/dev/null || true
  fi
}
cleanup() {
  status=$?
  [ -f "$proof/ship-original" ] && cp "$proof/ship-original" "$ship_config"
  rm -rf "$app/.nitro-ship/cloud-outbox"
  rmdir "$app/.nitro-ship" 2>/dev/null || true
  if [ -f "$proof/dev-vars-original" ]; then
    cp -p "$proof/dev-vars-original" "$dev_vars"
  elif [ -f "$proof/dev-vars-created" ]; then
    rm -f "$dev_vars"
  fi
  [ -n "$browser" ] && agent-browser --session "$browser" close >/dev/null 2>&1 || true
  stop "$cloud_server"
  [ -n "$installed" ] && on_device uninstall "$bundle_id" >/dev/null 2>&1 || true
  if [ -n "$device" ]; then
    on_device emu kill >/dev/null 2>&1 || true
  elif [ -n "$emulator_pid" ]; then
    kill "$emulator_pid" 2>/dev/null || true
  fi
  [ -n "$emulator_pid" ] && wait "$emulator_pid" 2>/dev/null || true
  if [ "$status" -ne 0 ] && [ -f "$proof/cloud.log" ]; then tail -40 "$proof/cloud.log" >&2; fi
  rm -rf "$proof"
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
fail() {
  echo "$*" >&2
  exit 1
}

random() { LC_ALL=C tr -dc 'a-z0-9' < /dev/urandom | head -c "$1"; }
sha256() { printf '%s' "$1" | shasum -a 256 | cut -d' ' -f1; }

# Throwaway credentials for this run only. None of them is printed.
admin_token="$(openssl rand -hex 32)"
cloud_token="nct_$(random 40)"
ingest_key="nik_$(random 24)"
project_id="prj_$(random 16)"
app_row="app_$(random 16)"
state="$proof/cloud-state"
now="$(date -u +%Y-%m-%dT%H:%M:%S.000Z)"

# Local Nitro Cloud: schema, one project with the Android app and an API token.
(
  cd "$cloud"
  export WRANGLER_SEND_METRICS=false
  node node_modules/wrangler/bin/wrangler.js d1 migrations apply DB --local --persist-to "$state" > "$proof/migrate.log" 2>&1
  node node_modules/wrangler/bin/wrangler.js d1 execute DB --local --persist-to "$state" --command "
    INSERT INTO organizations (id, name, created_at) VALUES ('org_$(random 16)', 'Proof', '$now');
    INSERT INTO projects (id, org_id, slug, name, created_at) SELECT '$project_id', id, 'nitroui-example', 'NitroUI Example', '$now' FROM organizations;
    INSERT INTO apps (id, project_id, platform, bundle_id, ingest_key, ota_server, ota_channels, created_at)
      VALUES ('$app_row', '$project_id', 'android', '$bundle_id', '$ingest_key', 'http://127.0.0.1:$ota_port', '[\"production\"]', '$now');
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

emulator_port=""
for candidate in $(seq 5554 2 5584); do
  if ! lsof -nP -iTCP:"$candidate" -iTCP:"$((candidate + 1))" -sTCP:LISTEN >/dev/null; then
    emulator_port="$candidate"
    break
  fi
done
[ -n "$emulator_port" ] || fail "No free emulator console port"
serial="emulator-$emulator_port"
# Copy the hardware profile and start with fresh app data.
avd_home="${ANDROID_AVD_HOME:-${ANDROID_EMULATOR_HOME:-${ANDROID_USER_HOME:-$HOME/.android}}/avd}"
avd_ini="$avd_home/$avd.ini"
[ -f "$avd_ini" ] || fail "Create the $avd AVD in Android Studio before running the proof"
avd_config="$(sed -n 's/^path=//p' "$avd_ini")/config.ini"
proof_avd="$proof/avd/$avd.avd"
mkdir -p "$proof_avd"
cp "$avd_config" "$proof_avd/config.ini"
awk -v path="$proof_avd" '/^path=/ { print "path=" path; next } !/^path\.rel=/' "$avd_ini" > "$proof/avd/$avd.ini"
ANDROID_AVD_HOME="$proof/avd" \
  "$emulator" -avd "$avd" -port "$emulator_port" -no-snapshot-load -no-snapshot-save -no-boot-anim \
  > "$proof/emulator.log" 2>&1 &
emulator_pid=$!
for attempt in $(seq 1 120); do
  if ! kill -0 "$emulator_pid" 2>/dev/null; then
    cat "$proof/emulator.log" >&2
    fail "Could not start $avd"
  fi
  if lsof -nP -a -p "$emulator_pid" -iTCP:"$emulator_port" -sTCP:LISTEN >/dev/null &&
    [ "$("$adb" -s "$serial" shell getprop sys.boot_completed 2>/dev/null)" = 1 ]; then
    device="$serial"
    break
  fi
  sleep 1
done
[ -n "$device" ] || fail "$avd did not boot"
[ "$(on_device shell getprop ro.product.cpu.abi)" = "arm64-v8a" ] || fail "$avd must be arm64"
on_device shell wm dismiss-keyguard
on_device shell input keyevent KEYCODE_HOME
on_device shell wm user-rotation lock 0


maps="$proof/maps"
echo "Building arm64 Release APK"
(
  cd "$app/android"
  export NITRO_UI_SOURCE_MAP_DIR="$maps" NITRO_OBSERVE_ANDROID_TEST_ENDPOINT="http://10.0.2.2:$cloud_port" \
    NITRO_OBSERVE_ANDROID_TEST_KEY="$ingest_key"
  ./gradlew --project-cache-dir "$proof/gradle-cache" :app:assembleRelease -PnitroUIAbis=arm64-v8a \
    "-PnitroOtaProofPort=$ota_port" "-PnitroOtaProofBuildDir=$proof/gradle"
) > "$proof/build.log" 2>&1 || { tail -80 "$proof/build.log" >&2; exit 1; }
output="$proof/gradle/outputs/apk/release"
apk="$output/$(jq -er '.elements[0].outputFile' "$output/output-metadata.json")"
unzip -p "$apk" assets/main.js > "$proof/main.hbc"
unzip -p "$apk" assets/nitro-observe.json | jq -e '.testOnlyLoopback == true' >/dev/null
bundle_sha="$(shasum -a 256 "$proof/main.hbc" | cut -d' ' -f1)"
[ -f "$maps/$bundle_sha.hbc.map" ] || fail "The release build kept no source map for $bundle_sha"

cp -p "$ship_config" "$proof/ship-original"
jq --arg url "http://127.0.0.1:$cloud_port" --arg project "$project_id" \
  '.cloud = { url: $url, projectId: $project }' "$proof/ship-original" > "$ship_config"
export NITRO_CLOUD_TOKEN="$cloud_token"
(cd "$workspace" && bun "$app/observe/upload-sourcemap.ts" "$app" "$maps" "$proof/main.hbc" android) > "$proof/map.json"
wait_for "source map of the embedded bundle" "SELECT COUNT(*) FROM source_maps WHERE bundle_sha256 = '$bundle_sha'" 1

on_device install "$apk" >/dev/null
installed=1
launch() { on_device shell am start -S -W -n "$component" "$@" >/dev/null; }
# Runs the app once with a crash-lab argument, then relaunches it normally so the queue is sent.
crash() {
  launch --es exampleCrash "$1"
  sleep "${2:-6}"
  launch
}

launch
wait_for "embedded session with its device model" \
  "SELECT COUNT(*) FROM app_sessions WHERE bundle_source = 'embedded' AND device_model IS NOT NULL" 1

crash native
# Release builds are minified by R8: the module's class names are obfuscated, its package is not.
wait_for "uncaught JVM exception with its Kotlin frames" \
  "SELECT COUNT(*) FROM crashes WHERE kind = 'native_crash' AND exception_type = 'java.lang.IllegalStateException' AND frames LIKE '%com.margelo.nitro.app.examplesupport.%' AND attributed = 1" 1
crash native-signal
wait_for "native SIGSEGV from ApplicationExitInfo" \
  "SELECT COUNT(*) FROM crashes WHERE kind = 'native_crash' AND (signal = 'SIGSEGV' OR exception_type LIKE '%SIGSEGV%') AND attributed = 1" 1
crash js-render
wait_for "render failure is a symbolicated js_fatal" \
  "SELECT COUNT(*) FROM crashes WHERE kind = 'js_fatal' AND symbolicated = 1 AND frames LIKE '%src/crash-lab.ts%'" 1
crash js-launch 8
wait_for "launch failure is a symbolicated js_fatal typed by its JavaScript error" \
  "SELECT COUNT(*) FROM crashes WHERE kind = 'js_fatal' AND exception_type = 'Error' AND message LIKE '%launch failure before registerApp%' AND symbolicated = 1" 1
wait_for "the launch failure counts once (no second fatal from the JVM rethrow)" \
  "SELECT MAX(n) FROM (SELECT COUNT(*) AS n FROM crashes WHERE fatal = 1 GROUP BY session_id)" 1
wait_for "four crashed sessions" "SELECT COUNT(DISTINCT session_id) FROM crashes WHERE fatal = 1 AND attributed = 1" 4

mkdir -p "$shots"
query "SELECT kind, update_key, coalesce(exception_type, ''), coalesce(signal, ''), symbolicated, coalesce(message, ''), device_model, os_version FROM crashes ORDER BY occurred_at" > "$shots/android-crashes.txt"
query "SELECT frames FROM crashes WHERE kind = 'native_crash' ORDER BY occurred_at" > "$shots/android-native-frames.json"
jvm_group="$(query "SELECT app_id || '-' || group_id FROM crashes WHERE exception_type = 'java.lang.IllegalStateException' LIMIT 1")"
signal_group="$(query "SELECT app_id || '-' || group_id FROM crashes WHERE kind = 'native_crash' AND exception_type <> 'java.lang.IllegalStateException' LIMIT 1")"
if command -v agent-browser >/dev/null 2>&1; then
  browser="$(agent-browser session id --scope worktree --prefix crash-proof-android)"
  base="http://127.0.0.1:$cloud_port"
  shot() {
    agent-browser --session "$browser" open "$base$1" >/dev/null
    agent-browser --session "$browser" wait --load networkidle >/dev/null 2>&1 || sleep 2
    agent-browser --session "$browser" screenshot --full "$shots/android-$2.png" >/dev/null
    echo "Screenshot android-$2.png"
  }
  agent-browser --session "$browser" set viewport 1440 1000 >/dev/null 2>&1 || true
  agent-browser --session "$browser" open "$base/auth/dev-login?returnTo=/projects/$project_id" >/dev/null
  shot "/projects/$project_id/crashes" crashes
  shot "/projects/$project_id/crashes/$jvm_group" jvm-crash
  shot "/projects/$project_id/crashes/$signal_group" native-signal
fi
echo "Android crash proof passed: JVM crash, SIGSEGV tombstone, JS render failure and launch failure"
echo "Artifacts in $shots"
