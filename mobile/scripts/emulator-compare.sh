#!/usr/bin/env bash
# Compares two builds of the application on one emulator, in the same job, one after the other (A B A B, so a slow
# moment of the machine does not fall on one build only):
#   - the cold start: `am start -W` five times (TotalTime), the median is what is compared;
#   - a recorded scenario with the finger shown on the screen (show_touches), for a person or a script to read frame by frame:
#       first visits of the tabs, a run of quick taps on the tabs, a run of quick swipes over the periods of three tabs;
#   - the frames the system counted as slow (dumpsys gfxinfo) for each part of the scenario.
# The emulator is slower than a phone: the numbers mean something only against each other.
set -u
OUT="$PWD/compare-results"
mkdir -p "$OUT"
PKG=app.monivra.finance.next
log() { echo "$*" | tee -a "$OUT/steps.txt"; }

adb shell settings put global hide_error_dialogs 1 >/dev/null 2>&1
adb shell settings put secure anr_show_background 0 >/dev/null 2>&1
adb shell settings put system show_touches 1 >/dev/null 2>&1
adb shell settings put system pointer_location 0 >/dev/null 2>&1

dump() { adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb pull /sdcard/ui.xml /tmp/ui.xml >/dev/null 2>&1; }
# The centre of the element named $1 that is lowest on the screen (the tab bar, not a title with the same word).
spot() {
  python3 - "$1" <<'PY'
import re, sys, xml.etree.ElementTree as ET
want = sys.argv[1]
best = None
for n in ET.parse("/tmp/ui.xml").iter("node"):
    if n.get("text") == want or n.get("content-desc") == want:
        a, b, c, d = map(int, re.findall(r"\d+", n.get("bounds")))
        if best is None or b > best[1]:
            best = ((a + c) // 2, (b + d) // 2)
if best:
    print(best[0], best[1])
PY
}
tap_text() {
  dump
  local xy
  xy=$(spot "$1")
  [ -z "$xy" ] && { log "NOT FOUND: $1"; return 1; }
  adb shell input tap $xy
}
launch() { adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1; }

run_build() {
  local label="$1" apk="$2"
  log "=== $label: $apk"
  adb uninstall $PKG >/dev/null 2>&1
  adb install -r "$apk" >/dev/null 2>&1 || { log "FAIL: install $label"; return 1; }
  adb shell pm grant $PKG android.permission.POST_NOTIFICATIONS >/dev/null 2>&1 || true
  # The first start and the basic set (the same data for every build).
  adb shell am force-stop $PKG
  launch
  for i in $(seq 20); do
    sleep 3; dump
    grep -q 'text="Start"' /tmp/ui.xml && break
    grep -q "isn't responding" /tmp/ui.xml && { xy=$(spot "Wait"); [ -n "$xy" ] && adb shell input tap $xy; }
  done
  tap_text "Start" || return 1
  sleep 6
  # The cold start, five times.
  local comp
  comp=$(adb shell cmd package resolve-activity --brief $PKG | tail -1 | tr -d '\r')
  : > "$OUT/$label-start.txt"
  for i in 1 2 3 4 5; do
    adb shell am force-stop $PKG; sleep 3
    adb shell am start -W -n "$comp" 2>/dev/null | tr -d '\r' | grep -E "TotalTime|WaitTime" | tr '\n' ' ' >> "$OUT/$label-start.txt"
    echo >> "$OUT/$label-start.txt"
    sleep 5
  done
  log "$label cold start: $(cat "$OUT/$label-start.txt" | tr '\n' ';')"
  # The scenario, recorded.
  adb shell am force-stop $PKG; sleep 2
  adb shell dumpsys gfxinfo $PKG reset >/dev/null 2>&1
  adb shell "screenrecord --bit-rate 6000000 --time-limit 70 /sdcard/$label.mp4" >/dev/null 2>&1 &
  local rec=$!
  sleep 2
  launch
  sleep 7
  dump
  local acc cat ops sta more
  acc=$(spot "Accounts"); cat=$(spot "Categories"); ops=$(spot "Operations"); sta=$(spot "Statistics"); more=$(spot "More")
  log "tabs: $acc | $cat | $ops | $sta | $more"
  local y=${cat##* }
  local xa=${acc%% *} xc=${cat%% *} xo=${ops%% *} xs=${sta%% *} xm=${more%% *}
  adb shell dumpsys gfxinfo $PKG reset >/dev/null 2>&1
  # Part 1: the first visits, a pause between.
  for x in $xc $xo $xs $xm $xa; do adb shell input tap $x $y; sleep 1.2; done
  adb shell dumpsys gfxinfo $PKG > "$OUT/$label-gfx-1-first-visits.txt" 2>&1
  adb shell dumpsys gfxinfo $PKG reset >/dev/null 2>&1
  # Part 2: a run of quick taps, 0.18 s apart, inside the phone's shell.
  adb shell "for x in $xc $xo $xc $xs $xo $xa $xc $xm $xs $xo $xc $xa $xs $xo $xc $xm $xa $xc $xo $xs; do input tap \$x $y; sleep 0.18; done"
  sleep 2
  adb shell dumpsys gfxinfo $PKG > "$OUT/$label-gfx-2-quick-taps.txt" 2>&1
  adb shell dumpsys gfxinfo $PKG reset >/dev/null 2>&1
  # Part 3: ten quick swipes over the periods, forward, then back, in three tabs.
  local w h
  read w h <<< "$(adb shell wm size | tr -d '\r' | grep -oE '[0-9]+x[0-9]+' | tail -1 | tr 'x' ' ')"
  local sy=$((h / 2)) sa=$((w * 85 / 100)) sb=$((w * 15 / 100))
  for x in $xc $xo $xs; do
    adb shell input tap $x $y; sleep 2
    adb shell "for i in 1 2 3 4 5 6 7 8 9 10; do input swipe $sa $sy $sb $sy 110; sleep 0.28; done; sleep 1.5; for i in 1 2 3 4 5 6 7 8 9 10; do input swipe $sb $sy $sa $sy 110; sleep 0.28; done"
    sleep 2
  done
  # Part 4: the three tabs of Accounts, swiped through (the underline is under the finger).
  adb shell input tap $xa $y; sleep 2
  adb shell "for i in 1 2 3 4; do input swipe $sa $sy $sb $sy 140; sleep 0.9; done; for i in 1 2 3 4; do input swipe $sb $sy $sa $sy 140; sleep 0.9; done"
  sleep 2
  adb shell dumpsys gfxinfo $PKG > "$OUT/$label-gfx-3-swipes.txt" 2>&1
  sleep 3
  adb shell pkill -l SIGINT screenrecord >/dev/null 2>&1 || true
  wait $rec 2>/dev/null
  sleep 2
  adb pull /sdcard/$label.mp4 "$OUT/$label.mp4" >/dev/null 2>&1 || log "no video for $label"
  adb shell rm -f /sdcard/$label.mp4
  adb logcat -d -s AndroidRuntime:E ReactNativeJS:E > "$OUT/$label-errors.txt" 2>&1
}

run_build a1 "$(ls results-apk-a/*.apk | head -1)"
run_build b1 "$(ls results-apk-b/*.apk | head -1)"
run_build a2 "$(ls results-apk-a/*.apk | head -1)"
run_build b2 "$(ls results-apk-b/*.apk | head -1)"
exit 0
