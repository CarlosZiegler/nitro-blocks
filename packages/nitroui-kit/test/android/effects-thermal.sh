#!/bin/bash
set -euo pipefail

# Run on a dedicated emulator with the release example APK installed.
device=${1:?Pass the emulator serial}
package="${NITROUI_APP_ID:-com.example.nitroui}"
adb=(adb -s "$device")
[[ "$device" == emulator-* ]] || { echo "An emulator is required" >&2; exit 1; }

cleanup() {
  "${adb[@]}" shell cmd thermalservice reset >/dev/null
}
trap cleanup EXIT

thermal_status() {
  "${adb[@]}" shell cmd thermalservice override-status "$1"
  "${adb[@]}" shell dumpsys thermalservice | tr -d '\r' | awk -v status="$1" '
    $0 ~ "Thermal Status: " status "$" { found = 1 }
    END { exit !found }
  '
}

count_frames() {
  "${adb[@]}" shell dumpsys gfxinfo "$package" reset >/dev/null
  sleep 2
  "${adb[@]}" shell dumpsys gfxinfo "$package" | awk '
    /Total frames rendered:/ && !found++ { print $4 }
    END { exit !found }
  '
}

thermal_status 0
"${adb[@]}" shell am start -S -W -n "$package/.MainActivity" --es exampleRoute border-beam
sleep 3
before=$(count_frames)

thermal_status 4
sleep 3
critical=$(count_frames)

# The same mounted views must resume without a tap, reload or prop update.
thermal_status 0
resumed=$(count_frames)

printf 'Frames over 2 seconds: nominal=%s critical=%s recovered=%s\n' "$before" "$critical" "$resumed"
[[ "$before" -ge 10 && "$critical" -le 3 && "$resumed" -ge 10 ]]
