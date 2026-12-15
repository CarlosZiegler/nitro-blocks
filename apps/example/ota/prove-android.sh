#!/bin/sh
set -eu

app="$(cd "$(dirname "$0")/.." && pwd)"
workspace="$(cd "$app/../.." && pwd)"
cd "$workspace"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
adb="$ANDROID_HOME/platform-tools/adb"
emulator="$ANDROID_HOME/emulator/emulator"
avd=Pixel_7a
port="${NITRO_OTA_PROOF_PORT:-28765}"
shots="${NITRO_OTA_PROOF_SHOTS:-$app/build/nitro-ota/proof-android}"
origin="http://127.0.0.1:$port"
bundle_id="${NITROUI_APP_ID:-com.example.nitroui}"
component="$bundle_id/.MainActivity"
worker="$workspace/packages/nitro-ota-server"
key_fixture="$workspace/packages/nitro-blocks-ota/spec/test-vectors/test-key.json"
source="$app/src/screens/CatalogScreen.tsx"
entry="$app/src/index.tsx"
gradle="$app/android/app/build.gradle.kts"
strings="$app/android/app/src/main/res/values/strings.xml"
registry_dir="$app/.nitro-ship/ota-registry"
registry="$registry_dir/development.json"
proof="$(mktemp -d "${TMPDIR:-/tmp}/nitro-ota-android.XXXXXX")"
server=""
device=""
emulator_pid=""
installed=""
registered=""

on_device() {
  "$adb" -s "$device" "$@"
}

stop_server() {
  if [ -n "$server" ]; then
    kill "$server" 2>/dev/null || true
    wait "$server" 2>/dev/null || true
    server=""
  fi
}

cleanup() {
  stop_server
  for backup in source entry gradle strings; do
    if [ -f "$proof/$backup-original" ]; then
      case "$backup" in
        source) cp "$proof/$backup-original" "$source" ;;
        entry) cp "$proof/$backup-original" "$entry" ;;
        gradle) cp "$proof/$backup-original" "$gradle" ;;
        strings) cp "$proof/$backup-original" "$strings" ;;
      esac
    fi
  done
  if [ -n "$registered" ]; then
    if [ -f "$proof/registry-original" ]; then
      mv "$proof/registry-original" "$registry"
    else
      rm -f "$registry"
      rmdir "$registry_dir" "$app/.nitro-ship" 2>/dev/null || true
    fi
  fi
  if [ -n "$installed" ]; then
    on_device uninstall "$bundle_id" >/dev/null 2>&1 || true
  fi
  if [ -n "$device" ]; then
    on_device emu kill >/dev/null 2>&1 || true
  elif [ -n "$emulator_pid" ]; then
    kill "$emulator_pid" 2>/dev/null || true
  fi
  if [ -n "$emulator_pid" ]; then
    wait "$emulator_pid" 2>/dev/null || true
  fi
  rm -rf "$proof"
}

trap cleanup EXIT
trap 'exit 1' HUP INT TERM

fail() {
  echo "$*" >&2
  exit 1
}

mkdir -p "$shots"
shots="$(cd "$shots" && pwd)"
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

build_release() {
  label="$1"
  echo "Building arm64 Release APK $label"
  (cd "$app/android" && ./gradlew --project-cache-dir "$proof/gradle-cache" \
    :app:assembleRelease -PnitroUIAbis=arm64-v8a \
    "-PnitroOtaProofPort=$port" "-PnitroOtaProofBuildDir=$proof/gradle") > "$proof/build-$label.log" 2>&1 || {
    tail -100 "$proof/build-$label.log" >&2
    return 1
  }
  output="$proof/gradle/outputs/apk/release"
  metadata="$output/output-metadata.json"
  file="$(jq -er 'select(.variantName == "release" and (.elements | length) == 1) | .elements[0].outputFile' "$metadata")"
  cp "$output/$file" "$proof/$label.apk"
  unzip -p "$proof/$label.apk" assets/nitro-ota.json > "$proof/descriptor-$label.json"
  jq -e --arg url "http://10.0.2.2:$port" --argjson keys "$public_keys" \
    '.baseURL == $url and .testOnlyLoopback and .publicKeys == $keys' "$proof/descriptor-$label.json" >/dev/null
  abi="$(unzip -Z1 "$proof/$label.apk" | awk -F / '$1 == "lib" { print $2 }' | sort -u)"
  [ "$abi" = arm64-v8a ] || fail "APK $label does not contain only arm64 native libraries"
  # Release shrinks resources: every native asset the descriptor promises must survive in the APK.
  "$ANDROID_HOME/build-tools/36.0.0/aapt2" dump resources "$proof/$label.apk" \
    | sed -n 's|^ *resource 0x[0-9a-f]* [a-z]*/\([A-Za-z0-9_]*\).*|\1|p' | sort -u > "$proof/resources-$label"
  jq -r '.nativeAssets[]' "$proof/descriptor-$label.json" | sort -u > "$proof/assets-$label"
  missing="$(comm -23 "$proof/assets-$label" "$proof/resources-$label")"
  [ -z "$missing" ] || fail "APK $label lacks native assets from its descriptor: $missing"
  echo "APK $label keeps all $(wc -l < "$proof/assets-$label" | tr -d ' ') descriptor assets"
  "$ANDROID_HOME/build-tools/36.0.0/aapt" dump badging "$proof/$label.apk" > "$proof/badging-$label"
  if grep -q '^application-debuggable' "$proof/badging-$label"; then
    fail "APK $label is debuggable"
  fi
  jq -er '.elements[0].versionCode' "$metadata" > "$proof/version-$label"
}

# The test build keeps the configured channel and swaps only the endpoint and trusted key.
channel="$(jq -er .channel "$app/ota/config.json")"
public_keys="$(jq -c '{(.keyId): .publicKeyBase64url}' "$key_fixture")"
install -m 600 "$key_fixture" "$proof/test-key.json"
build_release A
fingerprint="$(jq -er .runtimeFingerprint "$proof/descriptor-A.json")"
jq '.descriptor + {runtimeFingerprint, entry, embedded, nativeAssets}' \
  "$proof/descriptor-A.json" > "$proof/runtime-A.json"

if [ -f "$registry" ]; then cp -p "$registry" "$proof/registry-original"; fi
registered=1
version="$(jq -er '.elements[0].versionName' "$metadata")"
build="$(cat "$proof/version-A")"
node --input-type=module - "$app" "$proof/A.apk" "$version" "$build" <<'JS'
import { loadConfig, resolveProfile } from "./packages/nitro-blocks-ship/src/core/config.ts";
import { recordStoreBuild } from "./packages/nitro-blocks-ship/src/ota/registry.ts";
const [root, artifactPath, version, buildNumber] = process.argv.slice(2);
const config = await loadConfig(root);
const profileName = "development";
await recordStoreBuild(
  { root, config, profileName, ...resolveProfile(config, profileName), dryRun: false },
  { platform: "android", artifactPath, version, buildNumber },
);
JS

if lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null; then fail "Proof port $port is already in use"; fi
token="$(openssl rand -hex 32)"
(
  cd "$worker"
  export WRANGLER_SEND_METRICS=false
  exec node node_modules/wrangler/bin/wrangler.js dev --local --ip 127.0.0.1 --port "$port" \
    --persist-to "$proof/wrangler" --show-interactive-dev-session=false \
    --var "ADMIN_TOKEN:$token" --var "TRUSTED_PUBLIC_KEYS:$public_keys"
) > "$proof/server.log" 2>&1 &
server=$!
latest="$origin/v1/$bundle_id/android/$channel/latest?fingerprint=$fingerprint&install=proof"
status=""
for attempt in $(seq 1 30); do
  if ! kill -0 "$server" 2>/dev/null; then break; fi
  status="$(curl -s --max-time 1 -o /dev/null -w '%{http_code}' "$latest" || true)"
  if [ "$status" = 204 ]; then break; fi
  sleep 1
done
if [ "$status" != 204 ]; then cat "$proof/server.log" >&2; fail "Local Worker did not start"; fi

swiftc "$app/ota/read-screen.swift" -o "$proof/read-screen"
on_device install "$proof/A.apk"
installed=1

cold_launch() {
  on_device shell input keyevent KEYCODE_WAKEUP
  on_device shell wm dismiss-keyguard
  on_device shell am force-stop "$bundle_id"
  on_device shell am start -n "$component"
}

capture() {
  response="$(on_device emu screenrecord screenshot "$1")"
  case "$response" in
    OK*) ;;
    *) fail "Screenshot failed: $response" ;;
  esac
  [ -s "$1" ] || fail "Screenshot failed: $response"
}

screen_contains() {
  expected="$1"
  screenshot="$proof/$2.png"
  for attempt in $(seq 1 25); do
    capture "$screenshot"
    "$proof/read-screen" "$screenshot" > "$proof/screen.txt"
    # Vision sometimes reads the capital I in the catalog title as a lowercase l.
    if sed 's/NitroUl/NitroUI/g' "$proof/screen.txt" | grep -Fqx "$expected"; then
      cp "$screenshot" "$shots/ota-android-$2.png"
      echo "Screen shows: $expected"
      return
    fi
    sleep 1
  done
  cat "$proof/screen.txt" >&2
  fail "Expected screen text: $expected"
}

wait_for_notice() {
  expected_notice="$1"
  shift
  for attempt in $(seq 1 35); do
    on_device logcat -d -v raw "$@" -s NitroOTA:I > "$proof/ota.log"
    if grep -Fqx "$expected_notice" "$proof/ota.log"; then
      echo "NitroOTA: $expected_notice"
      return
    fi
    sleep 1
  done
  tail -50 "$proof/ota.log" >&2
  fail "Expected NitroOTA notice: $expected_notice"
}

tap_text() {
  for attempt in $(seq 1 15); do
    capture "$proof/tap.png"
    if point="$("$proof/read-screen" "$proof/tap.png" --find "$1")"; then
      # shellcheck disable=SC2086 # "x y"
      on_device shell input tap $point
      echo "Tapped: $1"
      return
    fi
    sleep 1
  done
  fail "Could not find '$1' to tap"
}

replace_once() {
  python3 - "$@" <<'PY'
from pathlib import Path
import sys

path, original, replacement = sys.argv[1:]
path = Path(path)
source = path.read_text()
if source.count(original) != 1:
    raise SystemExit(f"Expected '{original}' once in {path}")
path.write_text(source.replace(original, replacement))
PY
}

publish() {
  result="$proof/publish-$1.json"
  (
    cd "$app"
    export NITRO_OTA_KEY_FILE="$proof/test-key.json" NITRO_OTA_ADMIN_TOKEN="$token"
    pnpm exec nitro-ship update --profile development --platform android --channel "$channel" \
      --key-id "$(jq -er .keyId "$proof/test-key.json")" --rollout 100 --fingerprint "$fingerprint" --descriptor "$proof/runtime-A.json" --server "$origin" --json
  ) > "$result" || { cat "$result" >&2; return 1; }
  jq -er '
    select(.result.uploaded and .result.target.descriptorSource == "descriptor")
    | .result.updateId
  ' "$result"
}

cold_launch
screen_contains "Nitro Blocks" embedded-a
cp "$source" "$proof/source-original"
cp "$entry" "$proof/entry-original"
replace_once "$source" 'title: "Nitro Blocks"' 'title: "Nitro Blocks OTA B"'
id_b="$(publish B)"
# The update prompt checks on launch and downloads B in the background.
cold_launch
wait_for_notice "staged $id_b"
screen_contains "Restart now" prompt-b
screen_contains "Nitro Blocks" staged-b
pid_b="$(on_device shell pidof "$bundle_id")"
tap_text "Restart now"
screen_contains "Nitro Blocks OTA B" active-b
[ "$(on_device shell pidof "$bundle_id")" = "$pid_b" ] || fail "Restart now started a new process"
wait_for_notice "launchStarted $id_b 1" --pid="$pid_b"
wait_for_notice "ready $id_b" --pid="$pid_b"
echo "B applied in process $pid_b and confirmed after its first screen"

crash="OTA proof: C failed before root registration ($id_b)"
replace_once "$entry" 'registerApp(App);' \
  "if (Date.now() > 0) throw new Error(\"$crash\"); registerApp(App);"
id_c="$(publish C)"
cp "$proof/entry-original" "$entry"
cold_launch
wait_for_notice "staged $id_c"
screen_contains "Nitro Blocks OTA B" staged-c
pid_b="$(on_device shell pidof "$bundle_id")"
wait_for_notice "ready $id_b" --pid="$pid_b"

screen_contains "Restart now" prompt-c
tap_text "Restart now"
wait_for_notice "launchStarted $id_c 1" --pid="$pid_b"
wait_for_notice "rolledBack $id_c launch-failed" --pid="$pid_b"
for attempt in $(seq 1 20); do
  on_device logcat -d -b crash -v raw -s AndroidRuntime:E > "$proof/crash.log"
  if grep -Fq "$crash" "$proof/crash.log"; then break; fi
  sleep 1
done
grep -Fq "$crash" "$proof/crash.log" || fail "Expected C's evaluation crash during the reload"
capture "$shots/ota-android-crash-c.png"
echo "C failed during the in-process reload and was quarantined"

stop_server
if curl -s --max-time 1 -o /dev/null "$latest"; then fail "Local Worker still answers"; fi
cold_launch
screen_contains "Nitro Blocks OTA B" offline-b
pid_b="$(on_device shell pidof "$bundle_id")"
wait_for_notice "launchStarted $id_b 1" --pid="$pid_b"
wait_for_notice "ready $id_b" --pid="$pid_b"

activity_creations() {
  on_device logcat -d -b events -v raw --pid="$pid_b" -s wm_on_create_called:I |
    awk -v activity="$bundle_id.MainActivity" 'index($0, activity) { count++ } END { print count+0 }'
}

creations="$(activity_creations)"
[ "$creations" -gt 0 ] || fail "Could not observe the original Activity creation"
on_device shell wm user-rotation lock 1
for attempt in $(seq 1 20); do
  if [ "$(activity_creations)" -gt "$creations" ]; then break; fi
  sleep 1
done
[ "$(activity_creations)" -gt "$creations" ] || fail "Rotation did not recreate MainActivity"
[ "$(on_device shell pidof "$bundle_id")" = "$pid_b" ] || fail "Rotation restarted the process"
screen_contains "Nitro Blocks OTA B" rotated-b
on_device shell wm user-rotation lock 0

cp "$gradle" "$proof/gradle-original"
cp "$strings" "$proof/strings-original"
replace_once "$gradle" "versionCode = $build" "versionCode = $((build + 1))"
replace_once "$strings" '>Nitro Blocks</string>' '>Nitro Blocks New Build</string>'
replace_once "$source" 'title: "Nitro Blocks OTA B"' 'title: "Nitro Blocks New Build"'
build_release D
new_fingerprint="$(jq -er .runtimeFingerprint "$proof/descriptor-D.json")"
[ "$new_fingerprint" != "$fingerprint" ] || fail "APK D did not change the native fingerprint"
[ "$(cat "$proof/version-D")" -gt "$build" ] || fail "APK D did not increase the version code"
on_device install -r "$proof/D.apk"
cold_launch
screen_contains "Nitro Blocks New Build" replacement-d
pid_d="$(on_device shell pidof "$bundle_id")"
wait_for_notice "rejected $id_b wrong-fingerprint" --pid="$pid_d"
echo "Release proof passed: embedded A, Restart now into B, Restart now into crashing C, quarantine, offline B, Activity recreation on B, and incompatible binary replacement D"
