#!/bin/sh
set -eu

root=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
git_dir=$(git -C "$root" rev-parse --path-format=absolute --git-common-dir)
driver_tmp=$(mktemp "$git_dir/merge-i18n.XXXXXX")
attributes_tmp=
trap 'rm -f "$driver_tmp" "${attributes_tmp:-$driver_tmp}"' EXIT

cp "$root/scripts/merge-i18n.mjs" "$driver_tmp"
# Keep the installed version available when Git runs from another checkout.
mv "$driver_tmp" "$git_dir/merge-i18n.mjs"
git -C "$root" config --local merge.i18n-union.name 'Translation JSON three-way merge'
git -C "$root" config --local merge.i18n-union.driver 'node "$(git rev-parse --path-format=absolute --git-common-dir)/merge-i18n.mjs" %O %A %B %P'

# Older branches can also lack the versioned attributes that select the driver.
mkdir -p "$git_dir/info"
attributes="$git_dir/info/attributes"
existing_attributes=/dev/null
if [ -f "$attributes" ]; then
  existing_attributes=$attributes
fi
attributes_tmp=$(mktemp "$git_dir/info/attributes.XXXXXX")
awk '
  FILENAME == ARGV[1] {
    if ($1 !~ /^#/ && $NF == "merge=i18n-union") rules[++count] = $0
    next
  }
  { print; present[$0] = 1 }
  END {
    for (i = 1; i <= count; i++) {
      if (!present[rules[i]]) print rules[i]
    }
  }
' "$root/.gitattributes" "$existing_attributes" > "$attributes_tmp"
mv "$attributes_tmp" "$attributes"
