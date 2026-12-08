#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
temp="$(mktemp -d "${TMPDIR:-/tmp}/nitro-observe-swift.XXXXXX")"
trap 'rm -rf "$temp"' EXIT
swiftc -parse-as-library ios/ObserveModel.swift ios/ObserveCrash.swift ios/ObserveDiagnostics.swift \
  ios/ObserveQueue.swift ios/ObserveUpload.swift ios/ObserveClient.swift test/ObserveTests.swift -o "$temp/nitro-observe-tests"
mkdir "$temp/files"
"$temp/nitro-observe-tests" "$temp/files" "$temp/envelope.json"
# The sample envelope must pass the Cloud's own schema.
if command -v bun >/dev/null 2>&1; then
  bun test/validate-envelope.ts "$temp/envelope.json"
fi
