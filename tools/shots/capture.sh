#!/bin/zsh
# Captures the docs screenshots of every family from the installed Release example app.
# Usage: tools/shots/capture.sh <simulator-udid> <out-dir> [slug ...]
# Add showcase to the slug list for ten Fernway captures in light and dark.
# Writes <out-dir>/<slug>-light.webp, -dark.webp and -glass.webp (glass-capable families show their
# Liquid Glass sections only). Needs cwebp.
set -eu
UDID=$1 OUT=$2
shift 2
ROOT=${0:A:h:h:h}
BUNDLE="${NITROUI_APP_ID:-com.example.nitroui}"
WORK=$(mktemp -d /tmp/nitroui-shots.XXXXXX)
trap 'rm -rf "$WORK"' EXIT
mkdir -p "$OUT"
# slug and glass flag per family, from the catalog
bun -e '
  import { catalog } from "'"$ROOT"'/packages/nitro-blocks/src/catalog.ts";
  const only = process.argv.slice(1);
  for (const entry of catalog) if (!only.length || only.includes(entry.slug)) console.log(entry.slug, entry.glass ? 1 : 0);
' -- "$@" > "$WORK/families.txt"
xcrun simctl status_bar "$UDID" override --time 9:41 --batteryState charged --batteryLevel 100 --cellularMode active --cellularBars 4 --wifiBars 3

shoot() {
  local name=$1
  shift
  xcrun simctl terminate "$UDID" "$BUNDLE" 2>/dev/null || true
  xcrun simctl launch "$UDID" "$BUNDLE" "$@" >/dev/null
  if (( ${@[(I)-exampleTour]} )); then
    local status_file="$app_data/Documents/example-tour-status.txt"
    local tour_status=""
    for attempt in {1..100}; do
      [[ ! -f "$status_file" ]] || tour_status=$(cat "$status_file")
      [[ "$tour_status" == complete ]] && break
      if [[ -n "$tour_status" && "$tour_status" != pending ]]; then
        echo "Preview failed for $name: $tour_status" >&2
        return 1
      fi
      sleep 0.15
    done
    [[ "$tour_status" == complete ]] || { echo "Preview timed out for $name" >&2; return 1; }
  fi
  sleep 1.7
  xcrun simctl io "$UDID" screenshot --type=png --mask=ignored "$WORK/$name.png" >/dev/null 2>&1
  cwebp -quiet -q 82 -resize 0 1280 "$WORK/$name.png" -o "$OUT/$name.webp"
  echo "$OUT/$name.webp"
}

while read -r slug glass; do
  shoot "$slug-light" -exampleRoute "$slug" -exampleScheme light -exampleGlass off
  shoot "$slug-dark" -exampleRoute "$slug" -exampleScheme dark -exampleGlass off
  if [ "$glass" = 1 ]; then
    shoot "$slug-glass" -exampleRoute "$slug" -exampleScheme light -exampleGlass on -exampleSection glass
  else
    shoot "$slug-glass" -exampleRoute "$slug" -exampleScheme light -exampleGlass on
  fi
done < "$WORK/families.txt"

if (( ${@[(I)showcase]} )); then
  app_data=$(xcrun simctl get_app_container "$UDID" "$BUNDLE" data)
  for scheme in light dark; do
    for screen in home analytics transactions amount cards; do
      preview=()
      case "$screen-$scheme" in
        amount-*) preview=(-exampleTour preview-amount) ;;
        transactions-dark) preview=(-exampleTour preview-filters) ;;
        cards-dark) preview=(-exampleTour preview-card) ;;
      esac
      if (( ${#preview} )); then rm -f "$app_data/Documents/example-tour-status.txt"; fi
      shoot "fernway-$screen-$scheme" -exampleRoute showcase -exampleScreen "$screen" \
        -exampleScheme "$scheme" -exampleGlass on "${preview[@]}"
    done
  done
fi
xcrun simctl terminate "$UDID" "$BUNDLE" 2>/dev/null || true
