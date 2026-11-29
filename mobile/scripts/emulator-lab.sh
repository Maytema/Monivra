#!/usr/bin/env bash
# The Lab application on the Android emulator: the autotest started by a link, run to the end. Every step of the plan is a new
# process (the application restarts itself), so this shows that the chain goes on and the result appears.
# Results: emulator-results/lab/ (steps.txt, frames, perf lines, logcat).
set -u
OUT="$PWD/emulator-results/lab"
mkdir -p "$OUT"
PKG=app.monivra.finance.next.lab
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
dismiss() {
  dump
  if grep -q 'send you notifications' /tmp/ui.xml; then adb shell input keyevent 4; sleep 1.5; fi
  if grep -q 'text="Later"' /tmp/ui.xml; then tap "Later" >/dev/null 2>&1; fi
}
shot() { adb exec-out screencap -p > "$OUT/$1.png"; }

adb shell pm clear $PKG >/dev/null 2>&1
adb shell pm grant $PKG android.permission.POST_NOTIFICATIONS >/dev/null 2>&1 || true
adb shell settings put global hide_error_dialogs 1 >/dev/null 2>&1
adb logcat -c
adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1; sleep 8
for i in $(seq 40); do dump; grep -q 'text="Start"' /tmp/ui.xml && break; sleep 3; done
tap "Start" || { log "FAIL: no first screen"; shot fail-first-screen; exit 1; }
for i in $(seq 20); do dump; grep -q 'Overall balance' /tmp/ui.xml && break; sleep 2; done
grep -q 'Overall balance' /tmp/ui.xml || { dismiss; dump; }
grep -q 'Overall balance' /tmp/ui.xml || { log "FAIL: the application did not get past the first screen"; shot fail-first-screen; exit 1; }
log "started: the main screen is shown (pid $(adb shell pidof $PKG))"

# The test is started by the link: the Lab page fills the ledger and asks for the autotest, which restarts the application.
adb shell am start -a android.intent.action.VIEW -d "monivralab:///lab?auto=1&fill=100" $PKG >/dev/null 2>&1
log "autotest asked for by link"
last=0; idle=0; pids=""
for i in $(seq 160); do
  sleep 8
  adb logcat -d -s ReactNativeJS:V > "$OUT/js-log.txt" 2>&1
  steps=$(grep -c "\[perf\] autotest step" "$OUT/js-log.txt")
  pid=$(adb shell pidof $PKG | tr -d '\r')
  case " $pids " in *" $pid "*) ;; *) pids="$pids $pid";; esac
  grep -q "\[perf\] autotest done" "$OUT/js-log.txt" && { log "autotest done after $steps steps; processes seen:$pids"; break; }
  if [ "$steps" = "$last" ]; then idle=$((idle + 1)); else idle=0; last=$steps; log "step lines: $steps, process $pid"; fi
  if [ $idle -ge 24 ]; then log "FAIL: no progress for 3 minutes (steps $steps, process '$pid')"; shot stuck; adb shell dumpsys activity activities 2>/dev/null | grep -m3 "mResumedActivity\|topResumedActivity" | tee -a "$OUT/steps.txt"; break; fi
done
adb logcat -d -b crash > "$OUT/crash.txt" 2>&1
adb logcat -d -s ReactNativeJS:V > "$OUT/js-log.txt" 2>&1
grep "\[perf\]" "$OUT/js-log.txt" > "$OUT/perf.txt"
grep -c "FATAL" "$OUT/crash.txt" | sed 's/^/crash lines: /' | tee -a "$OUT/steps.txt"
sleep 3; shot final
dump; cp /tmp/ui.xml "$OUT/final-ui.xml"
grep -q "\[perf\] autotest done" "$OUT/perf.txt" || { log "FAIL: the autotest did not finish"; exit 1; }
log "result: the chain went to the end"
