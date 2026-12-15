#!/usr/bin/env bash
set -euo pipefail

# pnpm 12 dispatches to a platform package. Use the pinned Linux executable
# directly, without running the wrapper's installer or its download fallback.
version=$(node -p "require('./package.json').packageManager.match(/^pnpm@(\\d+\\.\\d+\\.\\d+)\\+sha512\\.[a-f0-9]{128}$/)[1]")
sha512=c9cf9095947ef7e9ebdbd2787d1ce13286a98314c10e776affea5eca8ab55d4b9f9d01677db5d4305b9d0c82b31e2e78e658a71aa98e9977e7d0da2e7cd81c3a
cd "$RUNNER_TEMP"
curl -fsS "https://registry.npmjs.org/@pnpm/exe.linux-x64/-/exe.linux-x64-$version.tgz" -o pnpm.tgz
echo "$sha512  pnpm.tgz" | sha512sum -c -
mkdir pnpm-bin
tar -xzf pnpm.tgz --strip-components=1 -C pnpm-bin package/pnpm
test "$(pnpm-bin/pnpm --version)" = "$version"
echo "$RUNNER_TEMP/pnpm-bin" >> "$GITHUB_PATH"
