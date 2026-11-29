#!/usr/bin/env bash
# Speed check on the Android emulator: the application gets a large ledger (3000 operations over 18 months, as
# after a year and a half of use) and a person's usual moves are made — tabs, the list, periods, an operation.
# For every move two things are written down:
#   - the pauses of the JavaScript thread ("[perf] stall …" lines of the speed-check build, platform/perf.ts);
#   - the frames the system counted as slow (dumpsys gfxinfo).
# perf-summary.txt puts them in one table; compare it between builds (the emulator is slower than a phone, so
# the numbers mean something only against each other).
set -u
OUT="$PWD/perf-results"
mkdir -p "$OUT"
PKG=app.monivra.finance.next
APK=$(ls results-apk/*.apk | head -1)
HERE="$(cd "$(dirname "$0")" && pwd)"
log() { echo "$*" | tee -a "$OUT/steps.txt"; }
shot() { sleep "${2:-1}"; adb exec-out screencap -p > "$OUT/$1.png"; }
# tap TEXT [PAUSE] [last]: taps the element whose text or description is TEXT; with "last", the last of several
# (a button below a heading of the same words).
tap() {
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb pull /sdcard/ui.xml /tmp/ui.xml >/dev/null 2>&1
  local xy
  xy=$(python3 - "$1" "${3:-first}" <<'PY'
import re, sys, xml.etree.ElementTree as ET
want, which = sys.argv[1], sys.argv[2]
found = [n for n in ET.parse("/tmp/ui.xml").iter("node") if n.get("text") == want or n.get("content-desc") == want]
if found:
    n = found[-1] if which == "last" else found[0]
    a, b, c, d = map(int, re.findall(r"\d+", n.get("bounds")))
    print((a + c) // 2, (b + d) // 2)
PY
)
  if [ -z "$xy" ]; then
    # A system window of the emulator ("Pixel Launcher isn't responding") can cover the application: it is
    # answered "Wait" and the tap tried once more.
    if [ -z "${RETRY:-}" ] && grep -q "isn't responding" /tmp/ui.xml 2>/dev/null; then
      log "system window: isn't responding — Wait"
      RETRY=1 tap "Wait" 1 && { RETRY=1 tap "$@"; return $?; }
    fi
    log "NOT FOUND: $1"; return 1
  fi
  { [ -n "${HOLD:-}" ] && adb shell input swipe $xy $xy 1000 || adb shell input tap $xy; }; log "tapped: $1"; sleep "${2:-1.5}"
}
# Where an element is, without tapping it (the taps of a measured move must not be delayed by a dump).
where() {
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb pull /sdcard/ui.xml /tmp/ui.xml >/dev/null 2>&1
  # The last match: a word of the screen under a sheet ("1" among the day numbers) comes earlier in the tree than the sheet's own.
  python3 - "$1" <<'PY'
import re, sys, xml.etree.ElementTree as ET
want = sys.argv[1]
hit = None
for n in ET.parse("/tmp/ui.xml").iter("node"):
    if n.get("text") == want or n.get("content-desc") == want:
        hit = n
if hit is not None:
    a, b, c, d = map(int, re.findall(r"\d+", hit.get("bounds")))
    print((a + c) // 2, (b + d) // 2)
PY
}
back() { adb shell input keyevent 4; sleep 1.2; }
# A measured move: the mark goes to the same log as the application's lines, the frame counters start at zero.
begin() {
  MOVE="$1"
  # One quoted string for the phone's shell: a name with brackets would otherwise be a syntax error there and
  # the mark would be lost.
  adb shell "log -t ReactNativeJS '[perf] mark $MOVE'"
  adb shell dumpsys gfxinfo $PKG reset >/dev/null 2>&1
}
finish() {
  sleep "${1:-2}"
  { echo "== $MOVE"; adb shell dumpsys gfxinfo $PKG | grep -E "Total frames rendered|Janky frames|50th percentile|90th percentile|95th percentile|99th percentile|Number Slow UI thread|Number Frame deadline missed"; } >> "$OUT/gfx.txt"
}

# The busy emulator often shows "Pixel Launcher isn't responding" over the application; the system is asked
# not to show such windows (the tap retry below stays as a second line).
adb shell settings put global hide_error_dialogs 1 >/dev/null 2>&1
adb shell settings put secure anr_show_background 0 >/dev/null 2>&1
adb install -r "$APK" > "$OUT/install.txt" 2>&1 && log "installed" || { log "FAIL: install"; cat "$OUT/install.txt"; exit 1; }
adb logcat -G 16M >/dev/null 2>&1 || true
adb logcat -c
adb shell pm grant $PKG android.permission.POST_NOTIFICATIONS >/dev/null 2>&1 || true
node "$HERE/perf-data.mjs" 3000 18 > /tmp/perf-data.json && adb push /tmp/perf-data.json /sdcard/Download/perf-data.json >/dev/null 2>&1
adb shell am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d "file:///sdcard/Download/perf-data.json" >/dev/null 2>&1

begin "cold start"
adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1
finish 25
begin "first screen: start with the basic set"
tap "Start"
finish 1

# The owner's case (0.3.7 phone, empty profile: every tab shows its empty state with an animation): quick taps on the
# tabs right after the first screen, while the profile is still empty. The ledger restore below fills the lists and the
# empty states are gone, so the moves further down never saw them. Tab taps go by coordinates taken once (no
# "uiautomator dump" inside a measured move). perf-summary.py counts the "tab press" and "tab press dropped" lines and
# the press-to-shown times of each move.
# shown_tab: the tab the bar shows as open (its "selected" state), written to the steps.
shown_tab() {
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb pull /sdcard/ui.xml /tmp/ui.xml >/dev/null 2>&1
  python3 - <<'PY'
import xml.etree.ElementTree as ET
names = ["Accounts", "Categories", "Operations", "Statistics", "More"]
found = [n.get("content-desc") for n in ET.parse("/tmp/ui.xml").iter("node") if n.get("content-desc") in names and n.get("selected") == "true"]
print(found[0] if found else "none")
PY
}
# The centre of a tab of the bottom bar (by its label, in the lowest eighth of the screen: the same words appear
# elsewhere on the screens, and a tap meant for a tab then went there — builds 100–110).
tab_xy() {
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb pull /sdcard/ui.xml /tmp/ui.xml >/dev/null 2>&1
  python3 - "$1" <<'PY'
import re, sys, xml.etree.ElementTree as ET
best = None
for n in ET.parse("/tmp/ui.xml").iter("node"):
    if n.get("content-desc") == sys.argv[1]:
        a, b, c, d = map(int, re.findall(r"\d+", n.get("bounds")))
        if b > 2050 and (best is None or b > best[1]): best = (a, b, c, d)
print(f"{(best[0] + best[2]) // 2} {(best[1] + best[3]) // 2}" if best else "540 1200")
PY
}
ops=$(tab_xy "Operations"); stats=$(tab_xy "Statistics"); cats=$(tab_xy "Categories"); accs=$(tab_xy "Accounts"); more=$(tab_xy "More")
log "empty profile, tab centres: accounts $accs, categories $cats, operations $ops, statistics $stats, more $more"
# The cost of each picture on its own (0.3.15): for every tab with a picture, a visit from another tab, 3.5 s on it with the
# picture playing (JS busy over those seconds, the frames the system drew, the press-to-shown time of the tab), then the same tab
# again after the picture was left running to its end ("settled": the picture at rest is the baseline the playing one is
# compared with). The tabs replay on every visit until the owner acts, so nothing here changes what the later moves see.
picture_cost() { # $1 kind, $2 tab centre, $3 another tab's centre
  adb shell input tap $3; sleep 1.5
  begin "picture $1: visit, playing (3.5 s)"; adb shell input tap $2; sleep 1.2; adb exec-out screencap -p > "$OUT/picture-$1-mid.png"; finish 2.5
  begin "picture $1: same tab, at rest (3 s, after the run)"; finish 3
}
picture_cost operations "$ops" "$accs"
picture_cost accounts "$accs" "$ops"
picture_cost statistics "$stats" "$ops"
picture_cost categories "$cats" "$ops"
begin "empty: Accounts → Statistics → Accounts (0.3 s)"
adb shell input tap $stats; sleep 0.3; adb shell input tap $accs
finish 3
log "empty, after Accounts → Statistics → Accounts: shown $(shown_tab) (expected Accounts)"
adb shell input tap $cats; sleep 2
begin "empty: Categories → Operations → Categories (0.3 s)"
adb shell input tap $ops; sleep 0.3; adb shell input tap $cats
finish 3
log "empty, after Categories → Operations → Categories: shown $(shown_tab) (expected Categories)"
# 12 taps, a different tab each time, 0.25-0.5 s apart; the order and the pauses come from a fixed seed.
mix=$(python3 - "$accs" "$cats" "$ops" "$stats" "$more" <<'PY'
import random, sys
random.seed(2311)
tabs = [a.split() for a in sys.argv[1:]]
last = 0  # the move starts on Accounts
for _ in range(12):
    last = random.choice([i for i in range(5) if i != last])
    print(tabs[last][0], tabs[last][1], round(random.uniform(0.25, 0.5), 2), last)
PY
)
adb shell input tap $accs; sleep 2
begin "empty: 12 taps in random tab order, 0.25-0.5 s apart"
while read -r x y pause _; do adb shell input tap $x $y </dev/null; sleep $pause; done <<< "$mix"
finish 3
# The same twelve taps every 0.2 s (the other app the owner filmed answered taps that fast), and the eye of the balance six times.
mix200=$(echo "$mix" | awk '{print $1, $2, 0.2, $4}')
tabs200() { # $1 name
  adb shell input tap $accs; sleep 2
  begin "$1: 12 taps every 0.2 s"
  while read -r x y pause _; do adb shell input tap $x $y </dev/null; sleep $pause; done <<< "$mix200"
  finish 3
  log "$1, after 12 taps every 0.2 s: shown $(shown_tab) (expected index $(echo "$mix200" | tail -1 | awk '{print $4}'))"
}
eye6() { # $1 tab centre ("x y"), $2 name
  adb shell input tap $1; sleep 2
  local xy; xy=$(where "Toggle balance visibility")
  [ -z "$xy" ] && { log "NOT FOUND: the eye on $2"; return; }
  begin "eye ($2): 6 taps 0.4 s apart"
  for i in $(seq 6); do adb shell input tap $xy; sleep 0.4; [ "$i" = 1 ] && case "$2" in *"tabs 3 "*) shot "eye-masked-$(echo "$2" | tr -c 'A-Za-z0-9\n' '-')" 0;; esac; done
  finish 2
}
last_tab=$(echo "$mix" | tail -1 | awk '{print $4}')
log "empty, after 12 random taps: shown $(shown_tab) (expected index $last_tab of Accounts, Categories, Operations, Statistics, More)"
tabs200 "empty"
eye6 "$accs" "empty, Accounts"
eye6 "$ops" "empty, Operations"

# Layers over an empty Operations tab (0.3.12): the add sheet opened right after entering the tab, while its picture runs,
# and again with the picture at rest (the person has acted: the period changed, the tab was seen). Written as "layer sheet
# shown" per move; perf-summary.py lists them. Then the period dialog: four picks of a tile, the old order (pick, then
# close) and the new one (close, then pick) in turns; "period dialog: tile tap to dialog gone" per pick.
adb shell input tap $accs; sleep 2
begin "empty: add sheet 0.7 s after entering Operations, picture running"
adb shell input tap $ops; sleep 0.7
tap "Add" 0 || true
finish 2
back
adb shell input tap $accs; sleep 1
adb shell input tap $ops; sleep 2
tap "Next period" 1 || true      # the person acts: pictures of seen tab screens stay at rest from now on
adb shell input tap $accs; sleep 1
adb shell input tap $ops; sleep 2
adb shell input tap $accs; sleep 1
begin "empty: add sheet 0.7 s after entering Operations, picture at rest"
adb shell input tap $ops; sleep 0.7
tap "Add" 0 || true
finish 2
back
for round in 1 2 3 4; do
  begin "empty: period dialog, tile pick $round"
  title_xy=$(python3 - <<'PY'
import re, xml.etree.ElementTree as ET
import subprocess
subprocess.run("adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb pull /sdcard/ui.xml /tmp/ui.xml >/dev/null 2>&1", shell=True)
for n in ET.parse("/tmp/ui.xml").iter("node"):
    if re.fullmatch(r"[A-Za-z]+ [0-9]{4}", n.get("content-desc") or ""):
        a, b, c, d = map(int, re.findall(r"\d+", n.get("bounds")))
        if 300 < (a + c) // 2 < 780:
            print((a + c) // 2, (b + d) // 2); break
PY
)
  [ -n "$title_xy" ] && adb shell input tap $title_xy; sleep 1.5
  if tap "Month" 0; then :; else tap "Today" 0 || true; fi
  finish 2
done
shot 12z-after-period-dialog 0

# The large ledger comes in as a data file, the way a person moves data from the first application.
tap "More"; tap "Data"; tap "Data file"; tap "Restore from file" 4
begin "read the file and open the restore page"
tap "perf-data.json" 6 || { tap "Show roots"; tap "Downloads"; tap "List view"; tap "perf-data.json" 6; }
finish 1
shot 00-restore-page 2
begin "restore 3000 operations"
tap "Replace data" 1.5 last; tap "Confirm" 1
finish 20
shot 01-after-restore 1

# ---- The cold tabs, variants in one build (this run only): the rest of the long check follows only when LAB_TABS=0 --------------------
lab_start() { # $1 flags (comma list, or "none")
  adb shell am force-stop $PKG; sleep 2
  local link="monivra:///"; [ "$1" != none ] && link="monivra:///?lab=$1"
  log "launch $1: $(adb shell am start -W -a android.intent.action.VIEW -d "$link" $PKG 2>&1 | grep -E 'TotalTime|WaitTime' | tr '\n' ' ')"
  sleep 10
}
declare -A ab_run
ab_cold() { # $1 name, $2 flags: a cold start, the first tap on each of three tabs, twelve quick taps
  lab_start "$2"
  local tabname xy
  for tabname in categories operations statistics; do
    case $tabname in operations) xy=$ops;; statistics) xy=$stats;; categories) xy=$cats;; esac
    begin "tabs ab_$1 first tap $tabname"; adb shell input tap $xy; finish 3
  done
  tabs200 "series 3000 ab_$1 tabs"
}
ab_fast() { # $1 name, $2 flags, $3 rep: two taps 100 ms apart on two tabs that were never shown
  lab_start "$2"
  begin "fast ab_$1 rep $3: Categories then Statistics 100 ms apart"
  adb shell "input tap $cats; sleep 0.1; input tap $stats"
  finish 3
  log "fast ab_$1 rep $3: shown $(shown_tab) (expected index 3)"
}
collect() {
  adb logcat -d -b crash > "$OUT/crash.txt" 2>&1
  adb logcat -d -s ReactNativeJS:V > "$OUT/js-log.txt" 2>&1
  grep "\[perf\]" "$OUT/js-log.txt" > "$OUT/perf.txt"
  python3 "$HERE/perf-summary.py" "$OUT/perf.txt" "$OUT/gfx.txt" > "$OUT/perf-summary.txt" 2>&1 || true
  cat "$OUT/perf-summary.txt"
  if grep -q "FATAL\|AndroidRuntime" "$OUT/crash.txt"; then log "FAIL: crash (see crash.txt)"; exit 1; fi
  log "result: measured"
}
# ---- noheight+stagger against base (this run only): first showings, the series, swipes of periods, the eye, cold start, fast pairs --
# A B B A in rounds (base, ns, ns, base, ...), eight rounds; every start: ab_cold (cold start, first tap on three tabs, 12 taps), ten swipes
# of the period back and forward on Operations, six taps of the eye on Accounts and on Operations; then ten pairs of taps 100 ms apart.
ns_names=(base nsr); ns_flags=(none noheight,stagger,ringref)
ab_more() { # $1 name: swipes of the period and the eye, in the application ab_cold left running
  adb shell input tap $accs; sleep 1.5; adb shell input tap $ops; sleep 2
  begin "series 3000 ab_$1 swipes: 10 fast swipes back"; for i in $(seq 10); do adb shell input swipe 250 1500 900 1500 90; sleep 0.25; done; finish 2
  begin "series 3000 ab_$1 return: 10 swipes forward"; for i in $(seq 10); do adb shell input swipe 900 1500 250 1500 90; sleep 0.25; done; finish 2
  eye6 "$accs" "ab_$1 eye Accounts"
  eye6 "$ops" "ab_$1 eye Operations"
}
# ---- The icons as a font (this run only): same screens against base pixel by pixel, then the first showings (base, iconfont) ------
# Four screens shot twice with no flag (the difference between two shots of the same build is the noise floor) and once with iconfont;
# perf-cmp.py counts the pixels that differ and draws them. Then six A B B A rounds of ab_cold.
if [ "${LAB_ICON:-1}" = 1 ]; then
  cmp_shots() { # $1 name, $2 flags
    lab_start "$2"; sleep 3
    local item
    for item in accounts:"$accs" operations:"$ops" categories:"$cats" statistics:"$stats"; do
      adb shell input tap ${item#*:}; sleep 4
      adb exec-out screencap -p > "$OUT/cmp-$1-${item%%:*}.png"
    done
  }
  cmp_shots base none; cmp_shots base2 none; cmp_shots iconfont iconfont
  python3 -m pip install --quiet --user pillow numpy >/dev/null 2>&1 || true
  python3 "$HERE/perf-cmp.py" "$OUT" base base2 iconfont 2>&1 | tee -a "$OUT/steps.txt"
  inames=(base iconfont); iflags=(none iconfont)
  for round in 0 1 2 3 4 5; do
    for k in 0 1; do
      if [ $((round % 2)) = 0 ]; then v=$k; else v=$((1 - k)); fi
      ab_cold "${inames[$v]}" "${iflags[$v]}"
    done
  done
  collect
  exit 0
fi
# ---- The weight of a row and the ring (this run only): base, ringref, noicon (every Icon an empty View), bare (the operation row one Text) ----
# A B B A in four rounds, each round all four variants (the order turns round by round); ab_cold: cold start, first taps, 12 taps.
if [ "${LAB_ROW:-0}" = 1 ]; then
  rnames=(base ringref noicon); rflags=(none ringref noicon)
  for round in 0 1 2 3 4 5; do
    for k in 0 1 2; do
      if [ $((round % 2)) = 0 ]; then v=$(( (k + round) % 3 )); else v=$(( (2 - k + round) % 3 )); fi
      ab_cold "${rnames[$v]}" "${rflags[$v]}"
    done
  done
  collect
  exit 0
fi
if [ "${LAB_NS:-0}" = 1 ]; then
  for round in 1 2 3 4; do
    for k in 0 1; do
      if [ $((round % 2)) = 1 ]; then v=$k; else v=$((1 - k)); fi
      ab_cold "${ns_names[$v]}" "${ns_flags[$v]}"; ab_more "${ns_names[$v]}"
    done
  done
  for rep in 1 2 3 4 5 6 7 8; do
    for k in 0 1; do
      if [ $((rep % 2)) = 1 ]; then v=$k; else v=$((1 - k)); fi
      ab_fast "${ns_names[$v]}" "${ns_flags[$v]}" $rep
    done
  done
  collect
  exit 0
fi
# ---- The size of the ledger (this run only): does the cost of a tab's first showing grow with the number of operations? ----------
# Books of 0, 1000 and 10000 operations (perf-data.mjs, same accounts and categories) in the order 0 1000 10000 10000 1000 0 (A B B A);
# at each size three cold starts with the first tap on Categories, Operations, Statistics and the series of 12 taps (ab_cold, no flags).
restore_size() { # $1 operations
  node "$HERE/perf-data.mjs" "$1" 18 > /tmp/perf-data.json && adb push /tmp/perf-data.json /sdcard/Download/perf-data.json >/dev/null 2>&1
  adb shell am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d "file:///sdcard/Download/perf-data.json" >/dev/null 2>&1
  adb shell am force-stop $PKG; sleep 2
  adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1; sleep 12
  tap "More"; tap "Data"; tap "Data file"; tap "Restore from file" 4
  tap "perf-data.json" 6 || { tap "Show roots"; tap "Downloads"; tap "List view"; tap "perf-data.json" 6; }
  tap "Replace data" 1.5 last; tap "Confirm" 1
  sleep "${2:-30}"
  log "restored a book of $1 operations"
}
if [ "${LAB_SIZES:-0}" = 1 ]; then
  for size in 0 1000 10000 10000 1000 0; do
    restore_size $size 40
    for rep in 1 2 3; do ab_cold "s$size" none; done
  done
  collect
  exit 0
fi
if [ "${LAB_TABS:-0}" = 1 ]; then
  names=(base noheight stagger noheight_stagger)
  flags=(none noheight stagger noheight,stagger)
  for round in 0 1 2 3 4 5 6 7; do
    for k in 0 1 2 3; do
      if [ $((round % 2)) = 0 ]; then v=$(( (k + round) % 4 )); else v=$(( (3 - k + round) % 4 )); fi
      ab_cold "${names[$v]}" "${flags[$v]}"
    done
  done
  for rep in 1 2 3 4 5 6 7 8 9 10; do
    for k in 0 1 2 3; do
      if [ $((rep % 2)) = 0 ]; then v=$(( (k + rep) % 4 )); else v=$(( (3 - k + rep) % 4 )); fi
      ab_fast "${names[$v]}" "${flags[$v]}" $rep
    done
  done
  collect
  exit 0
fi

back_swipe() { adb shell input swipe 250 1500 900 1500 ${1:-90}; }
next_swipe() { adb shell input swipe 900 1500 250 1500 ${1:-90}; }
# QUICK=1 (the default): the moves that find the cost of a page, a tab and the eye (the series at the end) and nothing else; QUICK=0 runs
# every move of the long check as well.
if [ "${QUICK:-1}" != 1 ]; then
# The first visit of every tab after a start with the large ledger (the owner's phone: Operations and Statistics took ~470 ms the
# first time, a repeat 100-170 ms), then the same visits again. Taps by coordinates, a pause long enough for the screen to settle.
adb shell am force-stop $PKG; sleep 2
begin "cold start with data"
adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1
finish 14
for pass in "cold first visit" "second visit"; do
  for tabname in operations statistics categories more accounts; do
    case $tabname in operations) xy=$ops;; statistics) xy=$stats;; categories) xy=$cats;; more) xy=$more;; accounts) xy=$accs;; esac
    begin "$pass: $tabname (data)"; adb shell input tap $xy; finish 3
  done
done
# ---- The moves -------------------------------------------------------------------------------------
begin "open tab Operations (first time)"; tap "Operations" 0; finish 6
shot 02-operations 0
begin "scroll the operations down (6 flicks)"
for i in 1 2 3 4 5 6; do adb shell input swipe 540 1800 540 600 120; sleep 0.7; done
finish 3
shot 02b-operations-scrolled 0
# Half a row more, so a day head is being pushed away by the next one (the sticky head must stay opaque).
adb shell input swipe 540 1400 540 1250 600; shot 02c-operations-sticky 1
begin "scroll the operations back up (6 flicks)"
for i in 1 2 3 4 5 6; do adb shell input swipe 540 600 540 1800 120; sleep 0.7; done
finish 3
begin "swipe to the previous period (3 times)"
for i in 1 2 3; do adb shell input swipe 200 1500 900 1500 200; sleep 2.5; done
finish 2
begin "swipe to the next period (3 times)"
for i in 1 2 3; do adb shell input swipe 900 1500 200 1500 200; sleep 2.5; done
finish 2
begin "open tab Statistics (first time)"; tap "Statistics" 0; finish 6
shot 03-statistics 0
begin "scroll the statistics (3 flicks down, 3 up)"
for i in 1 2 3; do adb shell input swipe 540 1800 540 600 150; sleep 0.8; done
for i in 1 2 3; do adb shell input swipe 540 600 540 1800 150; sleep 0.8; done
finish 2
begin "statistics: previous period and back"
adb shell input swipe 200 1500 900 1500 200; sleep 2.5; adb shell input swipe 900 1500 200 1500 200
finish 4
begin "open tab Categories (first time)"; tap "Categories" 0; finish 6
shot 04-categories 0
begin "open tab Accounts"; tap "Accounts" 0; finish 4
begin "tabs again: Operations, Statistics, Categories, Accounts"
for name in Operations Statistics Categories Accounts; do xy=$(where "$name"); adb shell input tap $xy; sleep 2; done
finish 2

tabs200 "data"
eye6 "$accs" "data, Accounts"
eye6 "$ops" "data, Operations"
eye6 "$stats" "data, Statistics"
eye6 "$cats" "data, Categories"
# The owner's complaints, one move each (build 100 on): a tab pressed soon after another one, two quick period
# swipes, the expense/income switch of the statistics, the pages that open slowly, a tab of a sheet chosen by a tap.
ops=$(tab_xy "Operations"); stats=$(tab_xy "Statistics"); cats=$(tab_xy "Categories"); accs=$(tab_xy "Accounts"); more=$(tab_xy "More")
log "tab centres: accounts $accs, categories $cats, operations $ops, statistics $stats, more $more"
adb shell input tap $ops; sleep 3
for gap in 1.5 0.8 0.4; do
  begin "tab back and forth, ${gap}s apart (Operations → Statistics → Operations)"
  adb shell input tap $stats; sleep $gap; adb shell input tap $ops
  finish 3
  log "after back and forth (${gap}s): shown $(shown_tab) (expected Operations)"
done
begin "tab chain quickly: Categories, Accounts, Statistics, Operations (0.5s apart)"
for xy in "$cats" "$accs" "$stats" "$ops"; do adb shell input tap $xy; sleep 0.5; done
finish 3
log "after the chain: shown $(shown_tab) (expected Operations)"
# A finger swipe (down, moves, up: like a hand, not one "swipe" command) inside a tab's pager, then at once a tap on
# another tab: does the first tap after a swipe reach the bar? (The owner: "the first press is ignored, the second
# works"; bar notes in perf.txt: "bar touched" without "tab press", "touch start with N touches".)
# (One gesture of 250 ms: separate motionevent commands are ~0.3 s apart, the finger rested longer than a long press
# and the rows went into selection — build 110.)
finger_swipe() { adb shell input swipe 950 1500 260 1500 250; }
for pair in "$cats:Categories:$accs:Accounts" "$accs:Accounts:$cats:Categories" "$ops:Operations:$accs:Accounts"; do
  IFS=: read from fname to tname <<< "$pair"
  adb shell input tap $from; sleep 2
  begin "finger swipe in $fname, then one tap on $tname"
  finger_swipe; sleep 0.6; adb shell input tap $to
  finish 2
  log "after a swipe in $fname, one tap on $tname: shown $(shown_tab) (expected $tname)"
done
period_title() { adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb pull /sdcard/ui.xml /tmp/ui.xml >/dev/null 2>&1; python3 - <<'PY'
import re, xml.etree.ElementTree as ET
# The title in the middle of the screen (the neighbours' titles are in the tree too, off to the sides).
t = []
for n in ET.parse("/tmp/ui.xml").iter("node"):
    name = n.get("text") or n.get("content-desc") or ""   # the period bar gives the title as a description
    if re.match(r"^[A-Z][a-z]+ \d{4}$", name):
        a, b, c, d = map(int, re.findall(r"\d+", n.get("bounds")))
        if 300 < (a + c) // 2 < 780: t.append(name)
print(t[0] if t else "?")
PY
}
before=$(period_title)
begin "two quick period swipes (0.35s apart)"
adb shell input swipe 900 1500 250 1500 120; sleep 0.35; adb shell input swipe 900 1500 250 1500 120
finish 3
shot 13-two-quick-swipes 0
log "two quick swipes: $before → $(period_title) (expected two months later)"
before=$(period_title)
begin "swipe back and forth quickly (0.35s apart)"
adb shell input swipe 250 1500 900 1500 120; sleep 0.35; adb shell input swipe 900 1500 250 1500 120
finish 3
shot 14-back-and-forth 0
log "back and forth: $before → $(period_title) (expected the same)"
adb shell input tap $stats; sleep 3
begin "statistics: Incomes"; tap "Incomes" 0; finish 3
begin "statistics: Expenses"; tap "Expenses" 0; finish 3
tap "More"
begin "open Budgets"; tap "Budgets" 0; finish 4
shot 11-budgets 0
back
begin "open Scheduled payments"; tap "Scheduled payments" 0; finish 4
shot 12-scheduled 0
back
adb shell input tap $ops; sleep 2

# ---- Fast period swipes (white pages task, build 109 on). Each block: a video, then the frames are read for empty
# pages (scripts/blank-frames.py, run after the build). The pager notes say per swipe whether the page the finger
# reached, and the one after it, had their contents drawn. `input` itself needs about 0.3 s per swipe here, so the
# "fastest" run is one swipe every ~0.3–0.4 s.
record() { adb shell "screenrecord --time-limit $2 /sdcard/$1.mp4" >/dev/null 2>&1 & REC=$!; sleep 1; }
stop_record() { wait $REC 2>/dev/null; sleep 1; adb pull "/sdcard/$1.mp4" "$OUT/$1.mp4" >/dev/null 2>&1 && log "video: $1.mp4" || log "video: $1 not recorded"; }
pss() { adb shell dumpsys meminfo $PKG | grep -m1 "TOTAL PSS" | awk '{print $3}'; }
fast_block() { # $1 tab centre, $2 name
  adb shell input tap $1; sleep 2
  log "memory before $2: $(pss) kB"
  record "20-$2-10-fast" 14
  begin "$2: 10 fast swipes back (0.25s apart)"; for i in $(seq 10); do back_swipe; sleep 0.25; done; finish 2
  stop_record "20-$2-10-fast"
  begin "$2: 10 fast swipes forward"; for i in $(seq 10); do next_swipe; sleep 0.25; done; finish 3
  log "memory after $2: $(pss) kB"
  # A swipe must never open a page: the tab bar has to be on the screen after each block (build 140: a swipe over the
  # Statistics tile "Scheduled transfers" opened the Scheduled page and every later step ran on it).
  if [ "$(shown_tab)" = none ]; then log "FAIL: after the swipes in $2 no tab is shown (a page was opened)"; shot "24x-left-tabs-$2" 0; back; adb shell input tap $1; sleep 2; fi
}
fast_block "$ops" operations
# Where the cost of a swipe is (0.3.19): the same 10 swipes back in nine settings of the speed-check build's PerfSwitch box (a tap moves to
# the next one, the fifth tap back to the first): A all on, B icons off, C plain rows, D warm off, E the old period object, F no list (the first 14 rows in a plain view), G no day heads, H no period bar, I no add button. The first
# block above is the cold one (the first swipes of the session). Every setting is measured three times, in the orders ABCDEFGHI, IHGFEDCBA and
# CFIBEHADG, so that the order of the settings does not decide; between two runs the pages are brought back to the starting period.
# The native views of the screen: all, and those of react-native-svg (the platform's own tree, from dumpsys).
view_count() {
  local dump; dump=$(adb shell dumpsys activity top 2>/dev/null)
  echo "all $(echo "$dump" | grep -cE '^\s+[A-Za-z0-9_.$]+\{[0-9a-f]+ ') svg $(echo "$dump" | grep -cE 'RNSVG|Svg')"
}
log "native views at rest after the cold block: $(view_count)"
fi
mode=0
mode_names=(all-on icons-off plain-rows warm-off old-period no-list no-day-heads no-period-bar no-add-button plain-scans ring-pager)
# The names the application writes ("[perf] setting <name>") for each setting, in the order the box cycles through them.
app_names=("all on" "icons off" "plain rows" "warm off" "old period object" "no list" "no day heads" "no period bar" "no add button" "plain scans" "ring pager")
# The setting the application is in now, from its own log line (none yet: the first, "all on").
app_setting() {
  local got; got=$(adb logcat -d -s ReactNativeJS:V 2>/dev/null | grep "\[perf\] setting " | tail -1 | sed 's/.*\[perf\] setting //' | tr -d '\r')
  echo "${got:-all on}"
}
# The application has no setting box any more (the settings were measuring switches): there is one way to draw, mode 0.
set_mode() { mode=$1; }
balanced() { # $1 run number, $2.. order (letters A-E)
  local run=$1 letter idx; shift
  for letter in "$@"; do
    idx=$(( $(printf '%d' "'$letter") - 65 ))
    set_mode $idx
    begin "swipes ${mode_names[$idx]} run $run: 10 fast swipes back"; for i in $(seq 10); do back_swipe; sleep 0.25; done; finish 2
    log "native views at rest after ${mode_names[$idx]} run $run: $(view_count)"
    # The way back is a move of its own (its pauses and page draws must not be added to the run before it).
    begin "return after ${mode_names[$idx]} run $run: 10 swipes forward"; for i in $(seq 10); do next_swipe; sleep 0.25; done; finish 2
  done
}
if [ "${QUICK:-1}" != 1 ]; then
balanced 1 A B C D E F G H I
balanced 2 I H G F E D C B A
balanced 3 C F I B E H A D G
fi
# A new expense with the keys, saved: the list must take it without drawing everything again. $1: a note for the name of the move
# (" (10000)" for the same on the larger ledger, which takes no pictures).
add_expense() {
  adb shell input tap $ops; sleep 2
  # The swipe blocks leave the period wherever the swipes ended (builds 141-143: August, September, December 2026). The new
  # expense has to go to a month that has operations and is not in the future, so the period is brought to the current month.
  this_month=$(date +"%B %Y")
  for step in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18; do
    now_title=$(period_title)
    [ "$now_title" = "$this_month" ] && break
    case "$now_title" in "?") break;; esac
    if [ "$(date -d "1 $now_title" +%s)" -lt "$(date -d "1 $this_month" +%s)" ]; then tap "Next period" 0.6 || break; else tap "Previous period" 0.6 || break; fi
  done
  log "period for the new expense: $(period_title) (wanted $this_month)"
  log "before the add menu: shown $(shown_tab) (expected Operations)"
  xy=$(where "New operation")
  begin "open the add menu"; adb shell input tap $xy; finish 3
  begin "add menu: tap the tab Incomes, then Expenses"; tap "Incomes" 1.2 last; tap "Expenses" 0 last; finish 2
  [ -z "$1" ] && shot 05a-add-menu 0
  # The last match: a row of the list under the sheet can carry the same word ("Food"); the sheet is later in the tree.
  begin "choose a category (the editor opens)"; tap "Food" 0 last || tap "Internet" 0 last; finish 3
  [ -z "$1" ] && shot 05b-editor-opened 0
  k1=$(where "1"); k2=$(where "2"); k5=$(where "5"); save=$(where "Save operation")
  begin "type 1 2 5 on the keys"
  adb shell input tap $k1; sleep 0.4; adb shell input tap $k2; sleep 0.4; adb shell input tap $k5
  finish 2
  [ -z "$1" ] && shot 05c-keys-typed 0
  log "keys at $k1 $k2 $k5, save at $save"
  begin "save the operation$1"; adb shell input tap $save; finish 5
}

# Series by the volume of the ledger: the 12 taps every 0.2 s and the eye on each tab, four runs (perf-summary.py: "profile x series"). The
# 0-operation series are the "empty" moves above; here the 3000 ledger is in, then the 10000 one is restored over it.
series() { # $1 operations, $2 run
  set_mode 0
  tabs200 "series $1 tabs $2"
  eye6 "$accs" "series $1 tabs $2 Accounts"
  eye6 "$ops" "series $1 tabs $2 Operations"
  eye6 "$stats" "series $1 tabs $2 Statistics"
  eye6 "$cats" "series $1 tabs $2 Categories"
}
series_block() { # $1 operations
  local run m n
  for run in 1 2 3; do series "$1" "$run"; done
  # The swipes on the native pager (the ring pager is out of the measurements: build 179), six runs.
  n=0
  for m in 0 0 0 0 0 0; do n=$((n + 1)); swipes_series "$1" "$m" "$n"; done
  tabs_again_series "$1"
}
# Ten fast swipes back and the way forward, the same at every volume of the ledger (the periods are paged the same way; what is asked is whether the
# cost of a page follows the number of operations).
swipes_series() { # $1 operations, $2 mode (0 index, 9 plain scans), $3 run
  local label=index; [ "$2" = 9 ] && label=scans; [ "$2" = 10 ] && label=ring
  set_mode $2
  adb shell input tap $ops; sleep 2
  begin "series $1 $label swipes $3: 10 fast swipes back"; for i in $(seq 10); do back_swipe; sleep 0.25; done; finish 2
  begin "series $1 $label return $3: 10 swipes forward"; for i in $(seq 10); do next_swipe; sleep 0.25; done; finish 2
}
# The move "tabs again" five times in a row, each of two kinds in balanced order (c d d c c d d c c d): "c" taps the four tabs at known places,
# "d" asks the screen where each tab is before every tap (a dump of the screen's tree between the taps, as the first measurement did). Both
# wait 2 s after each tap. Do the dumps themselves cost the pauses?
tabs_again_series() { # $1 operations
  local k=0 kind
  for kind in c c c c; do
    k=$((k + 1))
    # "r": the same as "c" with the ring pager on (mode 10), the others with it off (mode 0).
    if [ $kind = r ]; then set_mode 10; else set_mode 0; fi
    adb shell input tap $accs; sleep 2
    begin "tabsagain $1 $kind $k"
    for name in Operations Statistics Categories Accounts; do
      case $name in Operations) xy=$ops;; Statistics) xy=$stats;; Categories) xy=$cats;; Accounts) xy=$accs;; esac
      [ $kind = d ] && xy=$(where "$name")
      adb shell input tap $xy; sleep 2
    done
    finish 2
  done
  set_mode 0
}
series_block 3000
# The other paged screens and the vertical scroll inside the deck (the behaviour of the swipes, rn-migration after the deck): on every screen with a
# period 10 quick swipes back and 10 forward, three runs; the screenshots before, after the way back and after the way forward must show the same
# period at the start and at the end and a page with its content (no white page). The deck's own log gives the pages moved per run.
screens_series() {
  local name xy run
  for name in operations statistics categories; do
    case $name in operations) xy=$ops;; statistics) xy=$stats;; categories) xy=$cats;; esac
    adb shell input tap $accs; sleep 2; adb shell input tap $xy; sleep 3
    shot "swipes-$name-0-start" 1
    for run in 1 2 3; do
      begin "series 3000 $name swipes $run: 10 fast swipes back"; for i in $(seq 10); do back_swipe; sleep 0.25; done; finish 2
      [ $run = 1 ] && shot "swipes-$name-1-back10" 1
      begin "series 3000 $name return $run: 10 swipes forward"; for i in $(seq 10); do next_swipe; sleep 0.25; done; finish 2
      [ $run = 1 ] && shot "swipes-$name-2-forward10" 1
    done
    # The vertical scroll inside the page: down, a screenshot, up; the period in the title must not change.
    begin "scroll $name: 3 times down, 3 times up"
    for i in 1 2 3; do adb shell input swipe 540 1800 540 700 250; sleep 0.6; done
    shot "scroll-$name-1-down" 1
    for i in 1 2 3; do adb shell input swipe 540 700 540 1800 250; sleep 0.6; done
    finish 2
    shot "scroll-$name-2-up" 1
    # Sideways with a slant (a finger rarely goes straight): the page must change by one and the list must not jump.
    begin "slanted swipe $name: back, forward"
    adb shell input swipe 300 1700 850 1500 120; sleep 1.2; adb shell input swipe 850 1500 300 1700 120; sleep 1.2
    finish 2
    shot "swipes-$name-3-slanted" 1
  done
}
screens_series

# Variants compared inside this one build (platform/lab-flags.ts): the application is started with `monivra:///?lab=<flags>`, the flags are read
# before anything is drawn, and each variant is measured in blocks in the order A B C D D C B A (every variant twice, in both halves), so
# the runner's drift falls on all of them alike. Numbers are compared only inside this run, never with another build.
lab_start() { # $1 flags (comma list, or "none")
  adb shell am force-stop $PKG; sleep 2
  local link="monivra:///"; [ "$1" != none ] && link="monivra:///?lab=$1"
  log "launch $1: $(adb shell am start -W -a android.intent.action.VIEW -d "$link" $PKG 2>&1 | grep -E 'TotalTime|WaitTime' | tr '\n' ' ')"
  sleep 12
}
# Tabs, cold: base (A) and warm (B) in A B B A blocks, three times. A block: a cold start, a pause for the warming, the first tap on each
# of Categories, Operations and Statistics (the log tells when each tab's content was mounted), then two series of twelve quick taps
# (the log tells how many presses the bar saw).
ab_tabs() { # $1 name, $2 flags
  lab_start "$2"
  local tabname xy
  for tabname in categories operations statistics; do
    case $tabname in operations) xy=$ops;; statistics) xy=$stats;; categories) xy=$cats;; esac
    begin "tabs ab_$1 first tap $tabname"; adb shell input tap $xy; finish 3
  done
  tabs200 "series 3000 ab_$1 tabs a"
  tabs200 "series 3000 ab_$1 tabs b"
}
# (the tab blocks above were measured in build 205; not repeated in this run)
adb shell am force-stop $PKG; sleep 2
adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1; sleep 10

# The eye on a period that has rows (the ledger is in the past, so two months back from the empty current one): after the tap every amount on
# every tab must be masked, the tabs that were behind included. Screens are looked at by eye (builds/N/perf/mask-*.png), not decided by a script.
mask_check() {
  set_mode 0
  adb shell input tap $ops; sleep 2
  back_swipe; sleep 1; back_swipe; sleep 2
  shot mask-0-operations-shown 0
  local eye; eye=$(where "Toggle balance visibility")
  if [ -z "$eye" ]; then log "NOT FOUND: the eye for the masking check"; return; fi
  adb shell input tap $eye; sleep 1
  shot mask-1-operations-masked 0
  adb shell input swipe 540 1800 540 900 300; sleep 1
  shot mask-1b-operations-scrolled 0
  adb shell input tap $stats; sleep 2
  shot mask-2-statistics-masked 0
  adb shell input swipe 540 1800 540 700 300; sleep 1
  shot mask-2b-statistics-scrolled 0
  adb shell input tap $cats; sleep 2
  shot mask-3-categories-masked 0
  adb shell input tap $accs; sleep 2
  adb shell input tap 270 430; sleep 1
  shot mask-4-accounts-list-masked 0
  adb shell input tap 675 430; sleep 1
  shot mask-4b-accounts-total-masked 0
  adb shell input tap $eye; sleep 1
  shot mask-5-accounts-shown-again 0
  adb shell input tap $ops; sleep 2
  shot mask-6-operations-shown-again 0
  next_swipe; sleep 1; next_swipe; sleep 2
}
mask_check
# The same for Operations with the ring pager on: pages told a new period must show the mask on the period they are given.
mask_check_ring() {
  set_mode 10
  adb shell input tap $ops; sleep 2
  back_swipe; sleep 1; back_swipe; sleep 2
  local eye; eye=$(where "Toggle balance visibility")
  [ -z "$eye" ] && { log "NOT FOUND: the eye for the ring masking check"; set_mode 0; return; }
  shot mask-ring-0-shown 0
  adb shell input tap $eye; sleep 1
  shot mask-ring-1-masked 0
  back_swipe; sleep 1.5
  shot mask-ring-2-previous-period-masked 0
  next_swipe; sleep 1.5
  shot mask-ring-3-back-masked 0
  adb shell input tap $eye; sleep 1
  shot mask-ring-4-shown-again 0
  next_swipe; sleep 1; next_swipe; sleep 2
  set_mode 0
}

if [ "${QUICK:-1}" != 1 ]; then
# The first return to Operations after the tab was left for a while (build 172: ten pauses of 50-90 ms in the four seconds after the tab was
# drawn, "tabs again" 744 ms against 112 ms in the series), under the switches of PerfSwitch in balanced order: all on, no list, no day heads,
# no period bar, plain rows.
away_return() { # $1 letter
  local idx=$(( $(printf '%d' "'$1") - 65 ))
  set_mode $idx
  adb shell input tap $stats; sleep 6
  begin "away: return to Operations after 6 s (${mode_names[$idx]})"
  adb shell input tap $ops
  finish 5
}
for pass in 1 2; do
  if [ $pass = 1 ]; then order="A F G H C"; else order="C H G F A"; fi
  for letter in $order; do away_return $letter; done
done
set_mode 0
set_mode 3
begin "tab mix (warm off): 12 taps"; while read -r x y pause _; do adb shell input tap $x $y </dev/null; sleep $pause; done <<< "$mix"; finish 3
adb shell input tap $ops; sleep 2
set_mode 0
begin "tab mix (all on): 12 taps"; while read -r x y pause _; do adb shell input tap $x $y </dev/null; sleep $pause; done <<< "$mix"; finish 3
adb shell input tap $ops; sleep 2
record 21-operations-30-fastest 20
begin "operations: 30 swipes back, no pause"; for i in $(seq 30); do back_swipe 60; done; finish 3
stop_record 21-operations-30-fastest
shot 21-after-30 0
log "memory after 30: $(pss) kB"
record 22-operations-direction 10
begin "operations: direction changes (back, forward ×6, no pause)"; for i in $(seq 6); do back_swipe 60; next_swipe 60; done; finish 3
stop_record 22-operations-direction
begin "operations: revisit (30 swipes forward, no pause)"; for i in $(seq 30); do next_swipe 60; done; finish 3
shot 22-after-revisit 0
begin "operations: 5 fast swipes, then the tab Statistics at once"; for i in $(seq 5); do back_swipe 60; done; adb shell input tap $stats; finish 3
shot 23-after-swipes-tab 0
fast_block "$cats" categories
shot 24-categories-after 0
fast_block "$stats" statistics
shot 25-statistics-after 0
log "memory at the end: $(pss) kB"
# The floor of what the platform costs here: views of one kind mounted a fixed number at a time (features/perf-bench.tsx).
begin "bench: views of one kind"
adb shell am start -a android.intent.action.VIEW -d "monivra://perfbench" $PKG >/dev/null 2>&1
finish 75
shot 26-bench 0
back
# (The colour square is checked by the smoke test, which reaches the colour page.)

add_expense ""
shot 05-after-save 0

# The report of all 3000 operations (many pages): the first preview waits for its first pages behind the dialog,
# the rest are made in the background; the second opening must be at once (the pictures are kept).
tap "More"; tap "Data"; tap "Export data" 3
tap "Detailed transactions" 1
begin "report preview, first time (3000 operations)"; tap "Preview" 0
for i in $(seq 1 90); do sleep 1; adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb shell cat /sdcard/ui.xml 2>/dev/null | grep -q 'text="Preview of your data' && break; done
log "preview open after ${i}s"
finish 1
shot 08-preview 0
# A refusal leaves a message window: closed, so the moves after this one still find their way.
grep -q 'text="Preview of your data' /tmp/ui.xml 2>/dev/null || { adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb pull /sdcard/ui.xml /tmp/ui.xml >/dev/null 2>&1; grep -q 'text="Preview of your data' /tmp/ui.xml || { log "FAIL: the preview did not open"; tap "OK" 1 || true; }; }
begin "scroll the preview (8 flicks)"
for i in 1 2 3 4 5 6 7 8; do adb shell input swipe 540 1800 540 500 150; sleep 0.8; done
finish 2
shot 09-preview-scrolled 0
back
begin "report preview, second time"; tap "Preview" 0; sleep 3; finish 1
shot 10-preview-again 0
back; back; back


# The lock: a PIN is set, the screen locked, the PIN typed (time from the last digit to the open screen).
tap "More"; tap "Settings"; tap "Security"
tap "PIN code"
for k in 1 2 3 4; do tap "$k" 0.3; done
tap "Save" 0.5
for k in 1 2 3 4; do tap "$k" 0.3; done
begin "save the PIN"; tap "Save" 0; finish 5
tap "Lock now" 2
k1=$(where "1"); k2=$(where "2"); k3=$(where "3"); k4=$(where "4")
begin "type a wrong PIN (1111)"
for i in 1 2 3 4; do adb shell input tap $k1; sleep 0.25; done
finish 4
shot 06-wrong-pin 0
begin "type the right PIN (1234)"
adb shell input tap $k1; sleep 0.25; adb shell input tap $k2; sleep 0.25; adb shell input tap $k3; sleep 0.25; adb shell input tap $k4
finish 4
shot 07-unlocked 0


fi

# Lost digits on the PIN pad: three taps sent in three ways (in one shell call at once, in one call 0.3 s apart, and as separate calls 0.4 s apart),
# in the order A B C C B A, three times. The log says how many presses the pad saw and what value each saw; the digits are cleared with the
# backspace between the runs. Fewer presses than taps: lost before the application; as many presses but a shorter value: lost in the application.
pin_lab() {
  adb shell am force-stop $PKG; sleep 2
  adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1; sleep 10
  tap "More"; tap "Settings"; tap "Security"; tap "PIN code"
  for k in 1 2 3 4; do tap "$k" 0.3; done; tap "Save" 0.5
  for k in 1 2 3 4; do tap "$k" 0.3; done; tap "Save" 3
  tap "Lock now" 3
  local a b c kb; a=$(where "1"); b=$(where "2"); c=$(where "3"); kb=$(where "Backspace")
  local variant r
  for r in 1 2 3; do
    for variant in burst chain slow slow chain burst; do
      begin "pin $variant run $r: three taps"
      case $variant in
        burst) adb shell "input tap $a; input tap $b; input tap $c";;
        chain) adb shell "input tap $a; sleep 0.3; input tap $b; sleep 0.3; input tap $c";;
        slow) adb shell input tap $a; sleep 0.4; adb shell input tap $b; sleep 0.4; adb shell input tap $c;;
      esac
      sleep 1.5; finish 1
      begin "pin clear $variant run $r"
      for i in 1 2 3; do adb shell input tap $kb; sleep 0.5; done
      finish 1
    done
  done
}
pin_lab

adb logcat -d -b crash > "$OUT/crash.txt" 2>&1
adb logcat -d -s ReactNativeJS:V > "$OUT/js-log.txt" 2>&1
grep "\[perf\]" "$OUT/js-log.txt" > "$OUT/perf.txt"
python3 "$HERE/perf-summary.py" "$OUT/perf.txt" "$OUT/gfx.txt" > "$OUT/perf-summary.txt"

python3 "$HERE/perf-profile.py" "$OUT/js-log.txt" "$OUT" >> "$OUT/perf-summary.txt" 2>&1 || true
grep -v "\[perf-profile\]" "$OUT/js-log.txt" > "$OUT/js-log.tmp" && mv "$OUT/js-log.tmp" "$OUT/js-log.txt"
cat "$OUT/perf-summary.txt"
if grep -q "FATAL\|AndroidRuntime" "$OUT/crash.txt"; then log "FAIL: crash (see crash.txt)"; exit 1; fi
log "result: measured"
