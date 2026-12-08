#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
if [ "$(uname -s)" = Darwin ]; then
  sh test/swift.sh
else
  echo "The Apple native tests run on macOS."
fi
sh test/kotlin.sh
