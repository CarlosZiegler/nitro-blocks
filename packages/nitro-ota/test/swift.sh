#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
temp="$(mktemp -d "${TMPDIR:-/tmp}/nitro-ota-swift.XXXXXX")"
trap 'rm -rf "$temp"' EXIT
swiftc -parse-as-library ios/Manifest.swift ios/Store.swift ios/Service.swift ios/Transport.swift \
  ios/ReloadAttempt.swift test/NativeTests.swift -o "$temp/nitro-ota-tests"
"$temp/nitro-ota-tests" "${NITRO_OTA_VECTOR_DIR:-spec/test-vectors}"
