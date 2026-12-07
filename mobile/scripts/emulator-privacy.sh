#!/usr/bin/env bash
# "Hide preview" on the Android emulator: what the recent-apps card shows after the usual ways of leaving the
# application. Runs on its own emulator (job "privacy" of mobile.yml) on a fresh application. For every scenario: Home, then Recents, a
# screenshot of the Recents screen, and the system's own word about the window (dumpsys window: secure flags).
# A card that shows the screen as it is = not hidden. Results: emulator-results/privacy/ (steps.txt, *.png).
set -u
OUT="$PWD/emulator-results/privacy"
mkdir -p "$OUT"
PKG=app.monivra.finance.next
log() { echo "$(date +%T) $*" | tee -a "$OUT/steps.txt"; }
dump() { adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb pull /sdcard/ui.xml /tmp/ui.xml >/dev/null 2>&1; }
tap() {
  local xy try
  for try in 1 2 3; do
    dump
    xy=$(python3 - "$1" <<'PY'
import re, sys, xml.etree.ElementTree as ET
for n in ET.parse("/tmp/ui.xml").iter("node"):
    if n.get("text") == sys.argv[1] or n.get("content-desc") == sys.argv[1]:
        a, b, c, d = map(int, re.findall(r"\d+", n.get("bounds")))
        print((a + c) // 2, (b + d) // 2); break
PY
)
    [ -n "$xy" ] && break
    sleep 2
  done
  [ -z "$xy" ] && { log "NOT FOUND: $1"; return 1; }
  adb shell input tap $xy; sleep 1.5
}
# Closes a question that stands over the page: the system one about notifications, or the application's own.
dismiss() {
  dump
  if grep -q 'send you notifications' /tmp/ui.xml; then adb shell input keyevent 4; sleep 1.5; fi
  if grep -q 'text="Later"' /tmp/ui.xml; then tap "Later" >/dev/null 2>&1; fi
}
launch() { adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1; sleep "${1:-3}"; dump; grep -q 'text="Later"' /tmp/ui.xml && tap "Later" >/dev/null 2>&1; }
# The switch of a row (class Switch, described as "label, hint"): tapped at the right edge of its row.
tap_switch() {
  dismiss
  dump
  local xy w
  w=$(adb shell wm size | grep -o '[0-9]*x[0-9]*' | tail -1 | cut -dx -f1)
  xy=$(python3 - "$1" "$w" <<'PY'
import re, sys, xml.etree.ElementTree as ET
for n in ET.parse("/tmp/ui.xml").iter("node"):
    if n.get("class") == "android.widget.Switch" and (n.get("content-desc") or "").startswith(sys.argv[1]):
        a, b, c, d = map(int, re.findall(r"\d+", n.get("bounds")))
        print(int(sys.argv[2]) - 130, (b + d) // 2); break
PY
)
  [ -z "$xy" ] && { log "NOT FOUND: switch $1"; return 1; }
  adb shell input tap $xy; sleep 1.5
}
# Home, then Recents; $2 = seconds spent in the application before leaving is not needed: the caller waits.
recents() {
  adb shell input keyevent KEYCODE_HOME; sleep "${2:-1.5}"
  adb shell input keyevent KEYCODE_APP_SWITCH; sleep 2.5
  adb exec-out screencap -p > "$OUT/$1.png"
  adb shell dumpsys window windows 2>/dev/null | grep -i -A0 "FLAG_SECURE\|isSecure\|SECURE" | head -3 > "$OUT/$1-secure.txt"
  log "recents: $1 (secure lines: $(wc -l < "$OUT/$1-secure.txt"))"
  adb shell input keyevent KEYCODE_HOME; sleep 1
}
cur() { adb shell dumpsys window | grep -m1 mCurrentFocus; }

adb shell pm clear $PKG >/dev/null 2>&1
# The system question about notifications (and the application's own "Later" one) must not stand over the pages.
adb shell pm grant $PKG android.permission.POST_NOTIFICATIONS >/dev/null 2>&1 || true
adb shell settings put global hide_error_dialogs 1 >/dev/null 2>&1
# "Remove animations", as a person may set it: the text caret then stays lit instead of blinking (a screen that never stops moving cannot be read by uiautomator).
for key in transition_animation_scale animator_duration_scale window_animation_scale; do adb shell settings put global $key 0 >/dev/null 2>&1; done
launch 8
# The first screen, waited for up to two minutes (the busy emulator starts slowly after the other scripts), then the way past it.
for i in $(seq 40); do dump; grep -q 'text="Continue"' /tmp/ui.xml && break; sleep 3; done
tap "Continue" || { log "FAIL: no first screen"; exit 1; }
for i in $(seq 10); do sleep 1; dump; grep -q 'text="Start"' /tmp/ui.xml && break; done
tap "Start" || { log "FAIL: no first screen"; exit 1; }
# The Premium offer opens over the new application by itself: close it.
for i in $(seq 10); do sleep 1; dump; grep -q 'Money under control' /tmp/ui.xml && break; done
tap "Close" || true
for i in $(seq 20); do dump; grep -q 'Overall balance' /tmp/ui.xml && break; sleep 2; done
grep -q 'Overall balance' /tmp/ui.xml || { log "FAIL: the application did not get past the first screen"; adb exec-out screencap -p > "$OUT/fail-first-screen.png"; exit 1; }
log "started: the main screen is shown"

# 0: the setting is off (the card shows the screen).
recents p0-off
launch 3
# 1: the setting is switched on, and the application is left at once (no restart).
tap "More"; tap "Settings"; tap "Privacy"; tap_switch "Hide preview"; sleep 1
dump; log "switch checked after tap: $(grep -c "checked=\"true\"" /tmp/ui.xml)"
adb exec-out screencap -p > "$OUT/p1-setting-on.png"
recents p1-just-switched-on 0.3
launch 3
# 2: back to the first screen, a pass over the tabs, then leave.
adb shell input keyevent 4; adb shell input keyevent 4; sleep 1
for t in Accounts Categories Operations Statistics More Accounts; do tap "$t" >/dev/null 2>&1; done
recents p2-after-tabs
# 3: return from Recents, leave again, three times.
for k in 1 2 3; do launch 2; recents p3-again-$k 1; done
# 4: cold start (process killed): the stored setting must apply before the first leave.
adb shell am force-stop $PKG; sleep 1
launch 6
recents p4-cold-start 1
adb shell am force-stop $PKG; sleep 1
launch 6
recents p4b-cold-start-leave-at-once 0.2
# 5: a long stay, then leave.
launch 3; sleep 20
recents p5-after-long-stay
# 7: the activity is destroyed in the background (developer option "Don't keep activities") and made again on return: the window
# is a new one, the old listeners are gone. Leave twice: the first leave destroys the activity, the second is the new one's.
adb shell am force-stop $PKG; sleep 1; launch 6
adb shell settings put global always_finish_activities 1
recents p7a-destroyed-first-leave 1
launch 4
recents p7b-recreated-leave 1
adb shell settings put global always_finish_activities 0
# 8: the process is killed in the background and started again from Recents.
launch 4
adb shell input keyevent KEYCODE_HOME; sleep 1.5; adb shell am kill $PKG; sleep 1
adb shell input keyevent KEYCODE_APP_SWITCH; sleep 2.5; adb exec-out screencap -p > "$OUT/p8a-process-killed.png"
launch 6
recents p8b-restarted-leave 1
# 6: with a PIN: set, leave (locked), return, unlock, leave.
adb shell am force-stop $PKG; sleep 1; launch 6
tap "More"; tap "Settings"; tap "Security"; tap "PIN code protection"
for k in 1 2 3 4; do tap "$k"; done; sleep 1
for k in 1 2 3 4; do tap "$k"; done; sleep 2
adb exec-out screencap -p > "$OUT/p6a-pin-on.png"
recents p6b-pin-leave 1
launch 3
adb exec-out screencap -p > "$OUT/p6c-locked.png"
for k in 1 2 3 4; do tap "$k"; done; sleep 2
adb exec-out screencap -p > "$OUT/p6d-unlocked.png"
recents p6e-after-unlock 1
adb logcat -d -t 500 > "$OUT/logcat-tail.txt" 2>&1 || true
log "done"
