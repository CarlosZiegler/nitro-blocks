#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
temp="$(mktemp -d "${TMPDIR:-/tmp}/nitro-observe-kotlin.XXXXXX")"
trap 'rm -rf "$temp"' EXIT
sources=android/src/main/java/com/margelo/nitro/observe
# The plain-JVM sources: everything except the Android and Nitro bindings (HybridNitroObserve.kt,
# ObserveHttp.kt and ObserveExits.kt).
kotlinc "$sources/ObserveModel.kt" "$sources/ObserveQueue.kt" "$sources/ObserveUpload.kt" \
  "$sources/ObserveClient.kt" "$sources/ObserveCrash.kt" "$sources/ObserveTraces.kt" "$sources/ObserveSessions.kt" \
  "$sources/ObserveExitReport.kt" "$sources/ObserveUncaughtHandler.kt" test/ObserveTests.kt -nowarn -include-runtime -d "$temp/tests.jar"
mkdir "$temp/files"
java -cp "$temp/tests.jar" com.margelo.nitro.observe.ObserveTestsKt "$temp/files" "$temp/envelope.json"
# The sample envelope must pass the Cloud's own schema.
if command -v bun >/dev/null 2>&1; then
  bun test/validate-envelope.ts "$temp/envelope.json" android
fi
