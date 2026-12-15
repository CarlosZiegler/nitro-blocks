#!/bin/sh
set -eu
dir=$(cd "$(dirname "$0")/../.." && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
kotlinc "$dir/android/src/main/java/com/margelo/nitro/uikit/presentation/PresentationBounds.kt" \
  "$dir/test/android/PresentationBoundsTest.kt" -include-runtime -d "$work/test.jar"
java -cp "$work/test.jar" com.margelo.nitro.uikit.PresentationBoundsTestKt
