#!/usr/bin/env bash
# Perf-lab only. Installs ready APKs of old builds (branch mobile-builds), cold starts each, records the screen
# while Accounts -> Operations (first visit) -> Categories -> Operations are tapped, and writes frames and the
# position/width of the "New operation" button frame by frame (fab-frames.py). Test key only, not the owner's.
set -u
OUT="$PWD/fab-results"; mkdir -p "$OUT" apks
PKG=app.monivra.finance.next
BUILDS="${BUILDS:-207 159}"
REPEATS="${REPEATS:-1}"
log() { echo "$(date +%T) $*" | tee -a "$OUT/steps.txt"; }

git fetch --depth=1 --filter=blob:none origin mobile-builds >/dev/null 2>&1 || { log "FAIL: fetch mobile-builds"; exit 1; }
BT=$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)
[ -f debug.keystore ] || keytool -genkeypair -keystore debug.keystore -storepass android -keypass android -alias t -keyalg RSA -keysize 2048 -validity 3650 -dname "CN=lab" >/dev/null 2>&1
for n in $BUILDS; do
  if git show "FETCH_HEAD:builds/$n/RESIGN-ONLY-monivra-rn-$n.apk" > "apks/raw-$n.apk" 2>/dev/null && [ -s "apks/raw-$n.apk" ]; then
    "$BT/zipalign" -p -f 4 "apks/raw-$n.apk" "apks/$n.apk" && "$BT/apksigner" sign --ks debug.keystore --ks-pass pass:android --key-pass pass:android "apks/$n.apk" && log "prepared $n ($(stat -c %s apks/$n.apk) bytes)" || log "FAIL: sign $n"
    git show "FETCH_HEAD:builds/$n/BUILD.txt" > "$OUT/BUILD-$n.txt" 2>/dev/null || true
  else log "FAIL: no apk for $n"; fi
done

adb shell settings put global hide_error_dialogs 1 >/dev/null 2>&1
adb shell settings put system show_touches 1 >/dev/null 2>&1
adb shell settings put global window_animation_scale 0 >/dev/null 2>&1
adb shell settings put global transition_animation_scale 0 >/dev/null 2>&1
adb shell settings put global animator_duration_scale 0 >/dev/null 2>&1

xy() { # text -> "x y" from /tmp/ui.xml
  python3 - "$1" <<'PY'
import re, sys, xml.etree.ElementTree as ET
for n in ET.parse("/tmp/ui.xml").iter("node"):
    if n.get("text") == sys.argv[1] or n.get("content-desc") == sys.argv[1]:
        a, b, c, d = map(int, re.findall(r"\d+", n.get("bounds")))
        print((a + c) // 2, (b + d) // 2); break
PY
}
dump() { adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb pull /sdcard/ui.xml /tmp/ui.xml >/dev/null 2>&1; }

for n in $BUILDS; do
  [ -s "apks/$n.apk" ] || continue
  for r in $(seq "$REPEATS"); do
    T="$OUT/b$n-r$r"; mkdir -p "$T"
    adb uninstall $PKG >/dev/null 2>&1
    if ! adb install -r "apks/$n.apk" > "$T/install.txt" 2>&1; then log "FAIL: install $n: $(tail -1 $T/install.txt)"; break; fi
    adb shell pm grant $PKG android.permission.POST_NOTIFICATIONS >/dev/null 2>&1 || true
    adb shell am force-stop $PKG; sleep 1
    adb logcat -b all -c
    log "package: $(adb shell pm path $PKG | head -2 | tr '\n' ' ') abi: $(adb shell dumpsys package $PKG | grep -m1 -i primaryCpuAbi)"
    log "launch: $(adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 2>&1 | grep -v 'bash arg' | tr '\n' ' ' | cut -c1-400)"
    log "resolve: $(adb shell cmd package resolve-activity --brief -c android.intent.category.LAUNCHER $PKG 2>&1 | tr '\n' ' ' | cut -c1-200)"
    ok=0
    for i in $(seq 25); do sleep 3; dump; grep -q 'text="Start"' /tmp/ui.xml && { ok=1; break; }; grep -q "isn't responding" /tmp/ui.xml && { p=$(xy Wait); [ -n "$p" ] && adb shell input tap $p; }; done
    [ $ok = 1 ] || {
      log "FAIL: $n r$r no Start screen; pid='$(adb shell pidof $PKG)' abi='$(adb shell getprop ro.product.cpu.abilist)' focus='$(adb shell dumpsys window | grep -m1 mCurrentFocus)'"
      adb exec-out screencap -p > "$T/nostart.png"
      echo "--- texts on screen:"; grep -o 'text="[^"]\+"' /tmp/ui.xml | head -12
      echo "--- logcat from the launch (this app, crashes, translation):"; adb logcat -b all -d | grep -v "uiautomator\|NamespaceManager\|DeviceCapHelper\|attestation" | grep -E "monivra|MainActivity|FATAL|Fatal signal|SIGSEGV|SIGILL|SIGABRT|UnsatisfiedLink|dlopen|translation|houdini|ndk|died|Process |ActivityManager|Zygote|install|abi" | head -60 | cut -c1-300
      continue; }
    adb shell input tap $(xy Start); sleep 6; dump
    P_OPS=$(xy Operations); P_CAT=$(xy Categories)
    [ -n "$P_OPS" ] && [ -n "$P_CAT" ] || { log "FAIL: $n r$r tab positions (ops='$P_OPS' cat='$P_CAT')"; cp /tmp/ui.xml "$T/ui.xml"; continue; }
    echo "$P_OPS $P_CAT" > "$T/taps.txt"
    adb shell "rm -f /sdcard/rec.mp4; screenrecord --size 540x1200 --bit-rate 6000000 --time-limit 25 /sdcard/rec.mp4" &
    REC=$!; sleep 2
    adb shell input tap $P_OPS; sleep 3.5     # first visit to Operations
    adb shell input tap $P_CAT; sleep 3.5     # first visit to Categories
    adb shell input tap $P_OPS; sleep 3.5     # back to Operations
    adb shell pkill -l 2 screenrecord >/dev/null 2>&1; wait $REC 2>/dev/null; sleep 1
    adb pull /sdcard/rec.mp4 "$T/rec.mp4" >/dev/null 2>&1
    adb exec-out screencap -p > "$T/end.png"
    log "recorded $n r$r ($(stat -c %s $T/rec.mp4 2>/dev/null) bytes)"
    python3 .github/scripts/fab-frames.py "$T" "$n" "$r" "$P_OPS" "$P_CAT" 2>&1 | tee -a "$OUT/steps.txt"
  done
done
python3 .github/scripts/fab-frames.py --table "$OUT" 2>&1 | tee "$OUT/table.txt"
adb logcat -d -t 300 > "$OUT/logcat-tail.txt" 2>&1 || true
