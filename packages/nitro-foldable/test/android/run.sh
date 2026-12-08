#!/bin/sh
# JVM tests for the Android monitor's lifecycle logic. Needs kotlinc; no device or Android SDK.
set -eu
dir=$(cd "$(dirname "$0")/../.." && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
kotlinc "$dir/android/src/main/java/com/margelo/nitro/foldable/MonitorCore.kt" "$dir/test/android/MonitorCoreTest.kt" \
  -include-runtime -d "$work/test.jar"
java -cp "$work/test.jar" com.margelo.nitro.foldable.MonitorCoreTestKt
