#!/bin/sh
set -eu

app="$(cd "$(dirname "$0")/.." && pwd)"
workspace="$(cd "$app/../.." && pwd)"
cd "$workspace"
proof="$(mktemp -d "${TMPDIR:-/tmp}/nitro-ota-proof.XXXXXX")"
source="$app/src/screens/CatalogScreen.tsx"
entry="$app/src/index.tsx"
registry_dir="$app/.nitro-ship/ota-registry"
registry="$registry_dir/development.json"
registered=""
worker="$workspace/packages/nitro-ota-server"
server=""
device="${NITRO_OTA_PROOF_DEVICE:-}"
own_device=""
# agent-device taps "Restart now"; xcrun simctl has no touch input.
tapper="$(command -v agent-device || true)"
tap_session="nitro-ota-proof-$$"
tapping=""
stop_server() {
  if [ -n "$server" ]; then
    kill "$server" 2>/dev/null || true
    wait "$server" 2>/dev/null || true
    server=""
  fi
}
cleanup() {
  if [ -f "$proof/source-original" ]; then
    cp "$proof/source-original" "$source"
    cp "$proof/entry-original" "$entry"
  fi
  stop_server
  if [ -n "$tapping" ]; then
    "$tapper" close --session "$tap_session" >/dev/null 2>&1 || true
  fi
  if [ -n "$registered" ]; then
    if [ -f "$proof/registry-original" ]; then
      mv "$proof/registry-original" "$registry"
    else
      rm -f "$registry"
      rmdir "$registry_dir" "$app/.nitro-ship" 2>/dev/null || true
    fi
  fi
  if [ -n "$own_device" ]; then
    xcrun simctl shutdown "$own_device" 2>/dev/null || true
    xcrun simctl delete "$own_device"
  fi
  rm -rf "$proof"
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
if [ -z "$tapper" ]; then
  echo "Install agent-device to tap Restart now in the simulator" >&2
  exit 1
fi

if [ -z "$device" ]; then
  device="$(xcrun simctl create "NitroOTA proof" com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro com.apple.CoreSimulator.SimRuntime.iOS-26-5)"
  own_device="$device"
fi
xcrun simctl bootstatus "$device" -b > "$proof/boot.log" 2>&1 || { cat "$proof/boot.log"; exit 1; }
bundle_id="${NITROUI_APP_ID:-com.example.nitroui}"
# The test build keeps the configured channel and swaps only the endpoint and trusted key.
channel="$(jq -er .channel "$app/ota/config.json")"
if xcrun simctl get_app_container "$device" "$bundle_id" >/dev/null 2>&1; then
  echo "Use a dedicated simulator without the example installed" >&2
  exit 1
fi

port="${NITRO_OTA_PROOF_PORT:-28765}"
origin="http://127.0.0.1:$port"
shots="${NITRO_OTA_PROOF_SHOTS:-}"
key_fixture="$workspace/packages/nitro-blocks-ota/spec/test-vectors/test-key.json"
public_keys="$(jq -c '{(.keyId): .publicKeyBase64url}' "$key_fixture")"
if lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null; then
  echo "Proof port $port is already in use" >&2
  exit 1
fi
derived="${NITRO_OTA_PROOF_DERIVED:-$proof/DerivedData}"
xcodebuild -project "$app/ios/NitroUI.xcodeproj" -scheme NitroUI -configuration Release \
  -destination "id=$device" -derivedDataPath "$derived" ARCHS=arm64 CODE_SIGNING_ALLOWED=NO \
  NITRO_OTA_TEST_PORT="$port" build > "$proof/build.log" 2>&1 || {
    grep -E 'error:|BUILD FAILED' "$proof/build.log" || tail -50 "$proof/build.log"
    exit 1
  }
product="$derived/Build/Products/Release-iphonesimulator/NitroUI.app"
jq -e --arg url "$origin" --argjson keys "$public_keys" \
  '.baseURL == $url and .testOnlyLoopback and .publicKeys == $keys' "$product/nitro-ota.json" >/dev/null
if [ -n "$shots" ]; then mkdir -p "$shots"; fi
mkdir -p "$proof/Payload/NitroUI.app"
cp "$product/nitro-ota.json" "$product/main.hbc" "$proof/Payload/NitroUI.app/"
(cd "$proof" && zip -q App.ipa Payload/NitroUI.app/nitro-ota.json Payload/NitroUI.app/main.hbc)
# Pin the publish descriptor to the freshly built artifact so a stale build/nitro-ota/ios.json
# left over from a previous run cannot shadow it.
jq '.descriptor + {runtimeFingerprint, entry, embedded, nativeAssets}' \
  "$product/nitro-ota.json" > "$proof/App.ipa.ota.json"
if [ -f "$registry" ]; then
  cp -p "$registry" "$proof/registry-original"
fi
registered=1
version="$(plutil -extract CFBundleShortVersionString raw "$product/Info.plist")"
build="$(plutil -extract CFBundleVersion raw "$product/Info.plist")"
node --input-type=module - "$app" "$proof/App.ipa" "$version" "$build" <<'JS'
import { loadConfig, resolveProfile } from "./packages/nitro-blocks-ship/src/core/config.ts";
import { recordStoreBuild } from "./packages/nitro-blocks-ship/src/ota/registry.ts";
const [root, artifactPath, version, buildNumber] = process.argv.slice(2);
const config = await loadConfig(root);
const profileName = "development";
await recordStoreBuild(
  { root, config, profileName, ...resolveProfile(config, profileName), dryRun: false },
  { platform: "ios", artifactPath, version, buildNumber },
);
JS
fingerprint="$(jq -er .runtimeFingerprint "$product/nitro-ota.json")"

install -m 600 "$key_fixture" "$proof/test-key.json"
token="$(openssl rand -hex 32)"
(
  cd "$worker"
  export WRANGLER_SEND_METRICS=false
  exec node node_modules/wrangler/bin/wrangler.js dev --local --ip 127.0.0.1 --port "$port" \
    --persist-to "$proof/wrangler" --show-interactive-dev-session=false \
    --var "ADMIN_TOKEN:$token" --var "TRUSTED_PUBLIC_KEYS:$public_keys"
) > "$proof/server.log" 2>&1 &
server=$!
latest="$origin/v1/$bundle_id/ios/$channel/latest?fingerprint=$fingerprint&install=proof"
for attempt in 1 2 3 4 5 6 7 8 9 10; do
  kill -0 "$server" 2>/dev/null || { cat "$proof/server.log"; exit 1; }
  status="$(curl -s --max-time 1 -o /dev/null -w '%{http_code}' "$latest" || true)"
  if [ "$status" = "204" ]; then break; fi
  sleep 1
done
if [ "$status" != "204" ]; then cat "$proof/server.log"; exit 1; fi

xcrun simctl install "$device" "$product"
swiftc "$app/ota/read-screen.swift" -o "$proof/read-screen"
data="$(xcrun simctl get_app_container "$device" "$bundle_id" data)"

launch() {
  xcrun simctl launch --terminate-running-process "$device" "$bundle_id"
}
screen_contains() {
  expected="$1"
  screenshot="$proof/$2.png"
  for attempt in 1 2 3 4 5 6 7 8 9 10 11 12; do
    xcrun simctl io "$device" screenshot "$screenshot" >/dev/null 2>&1
    "$proof/read-screen" "$screenshot" > "$proof/screen.txt"
    if grep -Fqx "$expected" "$proof/screen.txt"; then
      if [ -n "$shots" ]; then cp "$screenshot" "$shots/ota-ios-$2.png"; fi
      echo "Screen shows: $expected"
      return
    fi
    sleep 1
  done
  echo "Expected screen text: $expected" >&2
  cat "$proof/screen.txt" >&2
  return 1
}
wait_for_state() {
  filter="$1"
  for attempt in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20; do
    state="$(find "$data/Library/Application Support/NitroOTA" -name state.json -print -quit 2>/dev/null || true)"
    if [ -n "$state" ] && jq -e "$filter" "$state" >/dev/null; then
      return
    fi
    sleep 1
  done
  echo "Expected OTA state: $filter" >&2
  if [ -n "$state" ]; then
    jq 'del(.updates)' "$state" >&2
  fi
  cat "$proof/server.log" >&2
  return 1
}
publish() {
  result="$proof/publish-$1.json"
  (
    cd "$app"
    export NITRO_OTA_KEY_FILE="$proof/test-key.json" NITRO_OTA_ADMIN_TOKEN="$token"
    pnpm exec nitro-ship update --profile development --platform ios --channel "$channel" \
      --key-id "$(jq -er .keyId "$proof/test-key.json")" --rollout 100 --fingerprint "$fingerprint" --server "$origin" --json
  ) > "$result" || { cat "$result" >&2; return 1; }
  jq -er '
    select(.result.uploaded and .result.target.descriptorSource == "descriptor")
    | .result.updateId
  ' "$result"
}

app_pid() {
  xcrun simctl spawn "$device" launchctl list |
    awk -v label="UIKitApplication:$bundle_id" 'index($3, label) == 1 && $1 != "-" { print $1 }'
}
tap() {
  tapping=1
  "$tapper" open "$bundle_id" --platform ios --udid "$device" --session "$tap_session" > "$proof/tap.log" 2>&1 ||
    { cat "$proof/tap.log" >&2; return 1; }
  "$tapper" press "$1" --session "$tap_session" >> "$proof/tap.log" 2>&1 ||
    { cat "$proof/tap.log" >&2; return 1; }
  echo "Tapped: $1"
}
wait_for_exit() {
  for attempt in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15; do
    if [ "$(app_pid)" != "$1" ]; then return; fi
    sleep 1
  done
  echo "Expected process $1 to end" >&2
  return 1
}

launch
screen_contains "Nitro Blocks" embedded

cp "$entry" "$proof/entry-original"
cp "$source" "$proof/source-original"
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
# The update prompt checks on launch and downloads B in the background.
launch
wait_for_state ".sequence == 1 and .staged == \"$id_b\""
screen_contains "Restart now" prompt-b
screen_contains "Nitro Blocks" staged-b
pid="$(app_pid)"
tap "Restart now"
screen_contains "Nitro Blocks OTA B" active-b
[ "$(app_pid)" = "$pid" ] || { echo "Restart now started a new process" >&2; exit 1; }
wait_for_state ".healthy[0] == \"$id_b\" and .pending == null and .staged == null"
echo "B applied in process $pid and confirmed after its first screen"

python3 - "$entry" <<'PY'
from pathlib import Path
import sys
path = Path(sys.argv[1])
source = path.read_text()
start = "registerApp(App);"
if source.count(start) != 1:
    raise SystemExit("Expected the NitroUI registration call once")
path.write_text(source.replace(start, 'if (Date.now() > 0) throw new Error("OTA proof: C failed before root registration");\n' + start))
PY
id_c="$(publish C)"
cp "$proof/source-original" "$source"
cp "$proof/entry-original" "$entry"
rm "$proof/source-original" "$proof/entry-original"

launch
screen_contains "Nitro Blocks OTA B" running-b
wait_for_state ".sequence == 2 and .staged == \"$id_c\""
screen_contains "Restart now" prompt-c
pid="$(app_pid)"
tap "Restart now"
wait_for_exit "$pid"
wait_for_state "(.quarantine | length) == 1 and .pending == null and .staged == null and .healthy[0] == \"$id_b\""
echo "C failed during the in-process reload and was quarantined"

stop_server
if curl -s --max-time 1 -o /dev/null "$latest"; then
  echo "Local Worker still answers" >&2
  exit 1
fi
launch
screen_contains "Nitro Blocks OTA B" offline-b
wait_for_state ".sequence == 2 and .healthy[0] == \"$id_b\" and .pending == null and (.quarantine | length) == 1"
jq -c '{sequence, healthy, quarantine}' "$state"
echo "Release proof passed: embedded A, Restart now into signed B, Restart now into crashing C, quarantine, offline B"
