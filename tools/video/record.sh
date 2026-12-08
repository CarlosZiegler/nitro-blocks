#!/bin/zsh
# Records one example-app tour from the simulator and composes the final video.
# Usage: tools/video/record.sh <simulator-udid> <tour> <out.mp4> <title> <subtitle> [extra launch args...]
# The Release example app must already be installed on the simulator. Composition needs Pillow:
# set PYTHON to an interpreter that can import it (default python3). MARK=<png> adds the logo to
# the cards; CARDS=--no-cards skips them.
set -eu
UDID=$1 TOUR=$2 OUT=$3 TITLE=$4 SUBTITLE=$5
shift 5
ROOT=${0:A:h:h:h}
WORK=$(mktemp -d /tmp/nitroui-video.XXXXXX)
BUNDLE="${NITROUI_APP_ID:-com.example.nitroui}"
bun "$ROOT/tools/video/tour-json.ts" "$TOUR" > "$WORK/tour.json"
SECONDS_TOTAL=$(python3 -I -c 'import json,sys; print(json.load(open(sys.argv[1]))["seconds"])' "$WORK/tour.json")
python3 -I -c 'import json,sys; json.dump(json.load(open(sys.argv[1]))["script"], open(sys.argv[2], "w"))' "$WORK/tour.json" "$WORK/script.json"
xcrun simctl status_bar "$UDID" override --time 9:41 --batteryState charged --batteryLevel 100 --cellularMode active --cellularBars 4 --wifiBars 3
xcrun simctl terminate "$UDID" "$BUNDLE" 2>/dev/null || true
xcrun simctl io "$UDID" recordVideo --codec=h264 --force "$WORK/raw.mov" &
RECORDER=$!
sleep 2
xcrun simctl launch "$UDID" "$BUNDLE" -exampleTour "$TOUR" "$@" >/dev/null
# The tour waits 2.5 s after launch before its first marker; a cold launch can take several more seconds.
sleep $(( SECONDS_TOTAL + 14 ))
kill -INT $RECORDER
wait $RECORDER || true
xcrun simctl terminate "$UDID" "$BUNDLE" 2>/dev/null || true
MARK_ARGS=()
if [ -n "${MARK:-}" ]; then MARK_ARGS=(--mark "$MARK"); fi
"${PYTHON:-python3}" -P "$ROOT/tools/video/compose.py" --raw "$WORK/raw.mov" --script "$WORK/script.json" \
  --out "$OUT" --title "$TITLE" --subtitle "$SUBTITLE" ${=CARDS:-} "${MARK_ARGS[@]}"
echo "raw recording kept at $WORK/raw.mov"
