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
adb logcat -G 64M >/dev/null 2>&1 || true
adb logcat -c
adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1; sleep 8
for i in $(seq 40); do dump; grep -q 'text="Start"' /tmp/ui.xml && break; sleep 3; done
tap "Start" || { log "FAIL: no first screen"; shot fail-first-screen; exit 1; }
for i in $(seq 20); do dump; grep -q 'Overall balance' /tmp/ui.xml && break; sleep 2; done
grep -q 'Overall balance' /tmp/ui.xml || { dismiss; dump; }
grep -q 'Overall balance' /tmp/ui.xml || { log "FAIL: the application did not get past the first screen"; shot fail-first-screen; exit 1; }
log "started: the main screen is shown (pid $(adb shell pidof $PKG))"

# The test is started by the link: the Lab page fills the ledger and asks for the autotest, which restarts the application. Twice in a
# row; the second time from a stopped application (a cold start by the link). The whole system log of each run is kept.
chain() { # $1 run number, $2 rounds per variant (the phone runs 3), $3 plan: full, chaos or touch
  local n=$1 runs=$2 plan=${3:-full} last=0 idle=0 pids="" steps pid
  adb logcat -c
  adb shell am start -a android.intent.action.VIEW -d "monivralab:///lab?auto=1\&fill=100\&runs=$runs\&plan=$plan" $PKG >/dev/null 2>&1
  log "run $n: $plan plan asked for by link"
  for i in $(seq 300); do
    sleep 8
    adb logcat -d -s ReactNativeJS:V > "$OUT/js-log-$n.txt" 2>&1
    steps=$(grep -c "\[perf\] autotest step" "$OUT/js-log-$n.txt")
    pid=$(adb shell pidof $PKG | tr -d '\r')
    case " $pids " in *" $pid "*) ;; *) pids="$pids $pid";; esac
    grep -q "\[perf\] autotest done" "$OUT/js-log-$n.txt" && { log "run $n: autotest done after $steps step lines; processes seen:$pids"; break; }
    if [ "$steps" = "$last" ]; then idle=$((idle + 1)); else idle=0; last=$steps; log "run $n: step lines $steps, process $pid"; fi
    if [ $idle -ge 24 ]; then log "FAIL run $n: no progress for 3 minutes (steps $steps, process '$pid')"; shot stuck-$n; adb shell dumpsys activity activities 2>/dev/null | grep -m3 "mResumedActivity\|topResumedActivity" | tee -a "$OUT/steps.txt"; break; fi
  done
  adb logcat -d -b all > "$OUT/logcat-full-$n.txt" 2>&1
  adb logcat -d -b crash > "$OUT/crash-$n.txt" 2>&1
  grep "\[perf\]" "$OUT/js-log-$n.txt" > "$OUT/perf-$n.txt"
  log "run $n: crash lines $(grep -c FATAL "$OUT/crash-$n.txt"), restarts seen in the log: $(grep -c 'START u0.*RestartActivity' "$OUT/logcat-full-$n.txt")"
  shot final-$n
  grep -q "\[perf\] autotest done" "$OUT/perf-$n.txt"
}
ok=1
chain 1 2 full || { log "FAIL: run 1 did not finish"; ok=0; }
adb shell am force-stop $PKG; sleep 2
chain 2 1 full || { log "FAIL: run 2 did not finish"; ok=0; }
# The chaos plan and the touch plan: three steps each, one per variant; every variant has to leave its own record.
chain 3 1 chaos || { log "FAIL: run 3 (chaos) did not finish"; ok=0; }
got=$(grep -o "chaos result [a-z]*" "$OUT/perf-3.txt" | sort -u | tr '\n' ' ')
log "run 3: chaos records: $got"
[ "$(echo $got | grep -o 'chaos result' | wc -l)" = 3 ] || { log "FAIL: run 3 did not leave a chaos record of each of the three variants (base, nhs, nf)"; ok=0; }
chain 4 1 touch || { log "FAIL: run 4 (touch) did not finish"; ok=0; }
got=$(grep -o "touch result [a-z]*" "$OUT/perf-4.txt" | sort -u | tr '\n' ' ')
log "run 4: touch records: $got"
[ "$(echo $got | grep -o 'touch result' | wc -l)" = 3 ] || { log "FAIL: run 4 did not leave a touch record of each of the three variants (base, nhs, nf)"; ok=0; }
# The first visit of Categories and of Statistics in a fresh process, with the engine profiler on (base and nhs): where the JavaScript time goes.
chain 5 1 profile || log "WARN: run 5 (profile) did not finish"
python3 "$(dirname "$0")/perf-profile.py" "$OUT/js-log-5.txt" "$OUT" > "$OUT/profile-summary.txt" 2>&1 || true
grep -E "profile first visit|profiler:" "$OUT/perf-5.txt" | tee -a "$OUT/steps.txt"
log "run 5: profiles read: $(grep -c '^Hermes profile' "$OUT/profile-summary.txt")"
grep -v "\[perf-profile\]" "$OUT/js-log-5.txt" > "$OUT/js-log-5.tmp" && mv "$OUT/js-log-5.tmp" "$OUT/js-log-5.txt"
# The period title seen hidden (the speed-check build's reaction in the period bar), per chaos run.
log "titles hidden in the chaos run: $(grep -c 'title hidden' "$OUT/perf-3.txt") lines; $(grep 'chaos titles hidden' "$OUT/perf-3.txt" | tr '\n' ' ')"
dump; cp /tmp/ui.xml "$OUT/final-ui.xml"
# The rules of a baseline profile, from what the runtime saw during the chains (the application is exercised the way the person uses it):
# the profile installer's broadcast makes ART write the methods it found hot, profman writes them in the rules' own syntax.
adb shell am broadcast -a androidx.profileinstaller.action.SAVE_PROFILE $PKG/androidx.profileinstaller.ProfileInstallReceiver >/dev/null 2>&1
sleep 6
if adb root >/dev/null 2>&1; then
  sleep 3
  prof=/data/misc/profiles/cur/0/$PKG/primary.prof
  apk=$(adb shell pm path $PKG | head -1 | cut -d: -f2 | tr -d '\r')
  adb shell "ls -la /data/misc/profiles/cur/0/$PKG/" > "$OUT/profile-files.txt" 2>&1
  adb pull $prof "$OUT/primary.prof" >/dev/null 2>&1
  adb shell "/apex/com.android.art/bin/profman --dump-classes-and-methods --profile-file=$prof --apk=$apk --dex-location=$apk" > "$OUT/baseline-prof.txt" 2> "$OUT/profman-errors.txt"
  log "baseline rules: $(wc -l < "$OUT/baseline-prof.txt") lines, $(grep -c '^[HSP]*L.*->' "$OUT/baseline-prof.txt") methods ($(wc -c < "$OUT/primary.prof") bytes of profile)"
else
  log "no root on this emulator: the profile was not taken"
fi
[ $ok = 1 ] || exit 1
log "result: the chains went to the end (autotest twice, chaos, touch)"
