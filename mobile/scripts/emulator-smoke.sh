#!/usr/bin/env bash
# Smoke test of the React Native APK on an Android emulator: install, first start, the basic set,
# an operation entered with the calculator, a restart (the operation must still be there), and no
# crash. Screenshots and the UI trees go to emulator-results/ for a person to look at.
set -u
OUT="$PWD/emulator-results"
mkdir -p "$OUT"
PKG=app.monivra.finance.next
APK=$(ls results-apk/*.apk | head -1)
log() { echo "$*" | tee -a "$OUT/steps.txt"; }
shot() { sleep "${2:-2}"; adb exec-out screencap -p > "$OUT/$1.png"; adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb pull /sdcard/ui.xml "$OUT/$1.xml" >/dev/null 2>&1; }
# Several screenshots in a row right after a screen opens (the picture of an empty screen is still moving): the frames
# show whether the animation stays in its place (a circle, a calendar, a banknote) while it plays.
burst() { for k in 1 2 3 4 5 6; do adb exec-out screencap -p > "$OUT/$1-$k.png"; done; }
# Taps the centre of the first element whose text or description is exactly $1.
tap() {
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb pull /sdcard/ui.xml /tmp/ui.xml >/dev/null 2>&1
  local xy
  xy=$(python3 - "$1" <<'PY'
import re, sys, xml.etree.ElementTree as ET
want = sys.argv[1]
for n in ET.parse("/tmp/ui.xml").iter("node"):
    if n.get("text") == want or n.get("content-desc") == want:
        a, b, c, d = map(int, re.findall(r"\d+", n.get("bounds")))
        print((a + c) // 2, (b + d) // 2); break
PY
)
  if [ -z "$xy" ]; then log "NOT FOUND: $1"; return 1; fi
  { [ -n "${HOLD:-}" ] && adb shell input swipe $xy $xy 1000 || adb shell input tap $xy; }; log "tapped: $1"; sleep 1.5
}
# tap_part TEXT FX FY: taps a point inside the element (FX, FY: fractions of its width and height), e.g. the top
# of the statistics ring.
tap_part() {
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb pull /sdcard/ui.xml /tmp/ui.xml >/dev/null 2>&1
  local xy
  xy=$(python3 - "$1" "$2" "$3" <<'PY'
import re, sys, xml.etree.ElementTree as ET
want, fx, fy = sys.argv[1], float(sys.argv[2]), float(sys.argv[3])
for n in ET.parse("/tmp/ui.xml").iter("node"):
    if n.get("text") == want or n.get("content-desc") == want:
        a, b, c, d = map(int, re.findall(r"\d+", n.get("bounds")))
        print(int(a + (c - a) * fx), int(b + (d - b) * fy)); break
PY
)
  if [ -z "$xy" ]; then log "NOT FOUND: $1"; return 1; fi
  adb shell input tap $xy; log "tapped: $1 at $2 $3"; sleep 1.5
}
has() { grep -q "text=\"[^\"]*$1" "$OUT/$2.xml" && log "OK: '$1' on $2" || { log "FAIL: '$1' not on $2"; FAILED=1; }; }
FAILED=0

adb install -r "$APK" > "$OUT/install.txt" 2>&1 && log "installed" || { log "FAIL: install"; cat "$OUT/install.txt"; exit 1; }
adb logcat -c
adb shell pm grant $PKG android.permission.POST_NOTIFICATIONS >/dev/null 2>&1 || true
adb shell settings put global hide_error_dialogs 1 >/dev/null 2>&1
# "Remove animations", as a person may set it: the text caret then stays lit instead of blinking (a screen that never stops moving cannot be read by uiautomator).
for key in transition_animation_scale animator_duration_scale window_animation_scale; do adb shell settings put global $key 0 >/dev/null 2>&1; done
adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1
# The first screen, waited for up to 60 s: the busy emulator often covers it with "Pixel Launcher isn't responding",
# answered "Wait" (builds 115, 119, 121 failed from the first step under that window).
for i in $(seq 20); do
  sleep 3
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb pull /sdcard/ui.xml /tmp/ui.xml >/dev/null 2>&1
  grep -q 'text="Continue"' /tmp/ui.xml && break
  grep -q "isn't responding" /tmp/ui.xml && RETRY=1 tap "Wait" 1 >/dev/null 2>&1 && log "system window: isn't responding — Wait"
done
shot 01-first-start 1
has "Continue" 01-first-start
# The first screen has two steps now: the welcome with "Continue", then the setup (currency, format) with "Start".
tap "Continue"
for i in $(seq 10); do sleep 1; adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb pull /sdcard/ui.xml /tmp/ui.xml >/dev/null 2>&1; grep -q 'text="Start"' /tmp/ui.xml && break; done
shot 01b-setup 0
has "Start" 01b-setup
tap "Start"
# The Premium offer opens by itself over the new application: check it, try the (not yet connected) buy button, close it.
for i in $(seq 10); do sleep 1; adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb pull /sdcard/ui.xml /tmp/ui.xml >/dev/null 2>&1; grep -q 'Money under control' /tmp/ui.xml && break; done
shot 01c-premium 0
has "Money under control" 01c-premium
has "Try free for 5 days" 01c-premium
has "Best offer" 01c-premium
tap "Try free for 5 days"
shot 01d-premium-unavailable 1
has "Not available yet" 01d-premium-unavailable
tap "OK"
# The offer is the last step of the first start: the cross goes on into the application. Tapped again if it is still there.
for i in 1 2 3; do
  sleep 1
  tap "Close" || break
  sleep 2
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb pull /sdcard/ui.xml /tmp/ui.xml >/dev/null 2>&1
  grep -q 'Money under control' /tmp/ui.xml || break
done
shot 02-accounts 3
has "Cash" 02-accounts
has "Overall balance" 02-accounts
# The sheet of an account opens over the list and closes with "back".
tap "Cash"
shot 02b-account-sheet 2
has "Current balance" 02b-account-sheet
has "Top up" 02b-account-sheet
adb shell input keyevent 4; sleep 1.5
shot 02c-sheet-closed 1
has "Overall balance" 02c-sheet-closed
tap "Operations"
shot 02d-operations-empty 2
tap "New operation"
shot 03a-add-menu 3
has "Add an operation" 03a-add-menu
tap "Food"
shot 03-editor 4
tap "Additionally"
shot 03b-additionally 2
adb shell input keyevent 4; sleep 1.5
for k in 1 2 5; do tap "$k"; done
shot 04-amount 1
tap "Save operation"
shot 05-after-save 3
has "125" 05-after-save
tap "Operations"
shot 06-operations 3
has "125" 06-operations
adb shell am force-stop $PKG
adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1
shot 07-restarted 20
tap "Operations"
shot 08-operations-after-restart 3
has "125" 08-operations-after-restart
# Search by comments: a word that no comment has leaves the list empty; closing the search brings it back.
if tap "Operation search"; then
  adb shell input text "zzqq"; sleep 2
  shot 08b-search-nothing 1
  tap "Close search"
  shot 08c-search-closed 2
  has "125" 08c-search-closed
fi
# A new operation on a past month goes to that month (its last day), not to today: Operations swiped back one month,
# an expense of 38 added there; it shows on that month, the current month keeps only the 125.
adb shell input swipe 250 1500 900 1500 200; sleep 2.5
tap "New operation"
tap "Food"
shot 08d-editor-on-past-month 3
for k in 3 8; do tap "$k"; done
tap "Save operation"
shot 08e-past-month-after-save 3
has "38" 08e-past-month-after-save
adb shell input swipe 900 1500 250 1500 200; sleep 2.5
shot 08f-current-month-again 1
has "125" 08f-current-month-again
# (A row on the screen, not the neighbouring month drawn beside it, and not the opening balance −38 of the month.)
python3 - "$OUT/08f-current-month-again.xml" <<'PY' && log "OK: the 38 is not on the current month" || { log "FAIL: the past-month 38 is on the current month"; FAILED=1; }
import re, sys, xml.etree.ElementTree as ET
rows = [n for n in ET.parse(sys.argv[1]).iter("node") if (n.get("content-desc") or "").startswith("Food, Cash, 38 ")]
seen = [n for n in rows if 0 <= int(re.findall(r"\d+", n.get("bounds"))[0]) < 1080]
sys.exit(1 if seen else 0)
PY
# A tour of the other screens (screenshots for a person; a missing label only logs NOT FOUND).
back() { adb shell input keyevent 4; sleep 1.5; }
tap "Accounts"
tap "Total"
shot 02e-accounts-total 2
tap "Accounts"
tap "Cash"
tap "Transfer"
shot 02f-transfer 3
back
tap "Cash"
tap "Edit"
shot 12-account-form 3
# The icon dialog, the icon list and the colour page (pages over the whole screen).
tap "Icon"
shot 12c-customize-icon 2
tap "Choose an icon"
shot 12d-icon-page 2
back
tap "Choose color"
shot 12e-color-page 2
# A finger led slowly across the colour square through its middle: the point must end under the finger, not jump
# elsewhere on the way.
# (Right to left: the colour of the test starts near the right corner.) The point must end at the left, x ≈ 400.
adb shell input motionevent DOWN 690 873; for x in $(seq 675 -15 400); do adb shell input motionevent MOVE $x 873; done
shot 12e1-color-drag-held 0
adb shell input motionevent UP 400 873
shot 12e1-color-dragged 1
# Past a corner of the square onto the ring (the owner: the point jumped at the corners): from the middle to the right
# corner and on over the ring, slowly; the point must stay in the corner.
adb shell input motionevent DOWN 560 873; for x in $(seq 580 15 790); do adb shell input motionevent MOVE $x 873; done
shot 12e2-color-past-corner-held 0
adb shell input motionevent UP 790 873
shot 12e2-color-past-corner 1
tap "Color code"
shot 12e2-color-hex-keyboard 2
back
back
back
tap "Account type"
shot 12g-select-type 2
back
adb shell input swipe 540 1800 540 600 300
shot 12b-account-form-end 2
tap "Account currency"
shot 12f-currency-sheet 2
adb shell input swipe 540 1900 540 900 200
shot 12h-currency-scrolled 1
back
back
tap "Categories"
shot 13-categories 3
tap "Change categories"
shot 13d-change-categories 3
tap "Food"
shot 13e-category-form 3
adb shell input swipe 540 1800 540 700 300
shot 13f-category-form-end 2
back
back
tap "Statistics"
shot 13b-statistics 3
adb shell input swipe 540 1800 540 600 300
shot 13c-statistics-scrolled 2
# The ring: the top of the band chooses the first slice (its name, sum and share in the middle), again clears it.
if tap_part "Category distribution" 0.5 0.08; then shot 13c2-donut-chosen 1; tap_part "Category distribution" 0.5 0.08; shot 13c3-donut-cleared 1; fi
tap "Filters"
shot 13g-filters 2
tap "All accounts"
shot 13h-filter-accounts 2
back
back
tap "Operations"
tap "More"
shot 14-more 3
for page in "Settings" "Scheduled payments" "Budgets"; do
  tap "$page"
  shot "15-$(echo "$page" | tr ' ' '-')" 3
  back
done
# A budget: the form of a new one, its period and category choices.
tap "Budgets"; burst 15m-budgets-moving
tap "Create a budget"
shot 15f-budget-form 2
tap "Monthly"
shot 15g-budget-period 2
back
tap "All expense categories"
shot 15h-budget-categories 2
back
back
back
# The period title of Budgets: an empty Budgets screen has no period bar (nothing to page through); once a budget exists the
# title opens the calendar. (The owner reported a title that did nothing on the empty screen, arrows worked.)
# tap_title taps the element whose description is a month and a year ("November 2026").
tap_title() {
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb pull /sdcard/ui.xml /tmp/ui.xml >/dev/null 2>&1
  local xy
  xy=$(python3 - <<'PY'
import re, xml.etree.ElementTree as ET
for n in ET.parse("/tmp/ui.xml").iter("node"):
    if re.fullmatch(r"[A-Za-z]+ [0-9]{4}", n.get("content-desc") or ""):
        a, b, c, d = map(int, re.findall(r"\d+", n.get("bounds")))
        print((a + c) // 2, (b + d) // 2); break
PY
)
  if [ -z "$xy" ]; then log "NOT FOUND: period title"; return 1; fi
  adb shell input tap $xy; log "tapped: period title"; sleep 1.5
}
tap "Budgets"
shot 15m2-budgets-empty 2
if grep -Eq 'content-desc="[A-Za-z]+ [0-9]{4}"' "$OUT/15m2-budgets-empty.xml"; then log "FAIL: the empty Budgets screen shows a period bar"; FAILED=1; else log "OK: no period bar on the empty Budgets screen"; fi
tap "Create a budget"
if tap "Enter the title"; then
  adb shell input text "Food"; sleep 1
  adb shell input keyevent KEYCODE_BACK; sleep 1   # closes the keyboard
fi
if tap "Budget"; then
  for k in 5 0 0; do tap "$k"; done
  tap "Save"
  tap "Create"
fi
shot 15m3-budgets-with-one 3
if tap_title; then
  shot 15m4-budgets-period-calendar 2
  has "Today" 15m4-budgets-period-calendar
  tap "Cancel" || back
else
  log "FAIL: no period title on Budgets with a budget"; FAILED=1
fi
back
# A scheduled payment: created through the dialog, then opened (the sheet has Delete, Duplicate, Skip, Add now
# in two columns), and the page with a payment (the "Add" button, the details under the row).
tap "Scheduled payments"; burst 15m-scheduled-moving
tap "Create"
shot 15a-schedule-create 2
# The Recur and Reminder windows (arrow, value, arrow; the outlined list button), each closed with Cancel.
if tap "Recur"; then shot 15a2-recur-window 2; tap "Cancel"; fi
if tap "Reminder"; then shot 15a3-reminder-window 2; tap "Cancel"; fi
tap "Complete"
shot 15b-schedule-menu 2
tap "Food"
for k in 3 7; do tap "$k"; done
tap "Save operation"
shot 15c-schedule-saved 3
# A long press starts the choice of several payments (the header shows how many, select all and delete); Back leaves it.
HOLD=1 tap "Food"; unset HOLD  # (a variable given to a function stays set after it)
shot 15c2-schedule-selected 1
has "Selected: 1" 15c2-schedule-selected
back
shot 15c3-schedule-selection-left 1
tap "Food"
shot 15d-schedule-opened 3
adb shell input swipe 540 2000 540 1000 300
shot 15e-schedule-opened-end 2
back
back
tap "More"
tap "Settings"
for page in "Formatting" "Styles and elements" "Backups" "Notifications" "Security" "Privacy"; do
  tap "$page"
  shot "15s-$(echo "$page" | tr ' ' '-')" 2
  if [ "$page" = "Notifications" ]; then
    # "Run notification" must drop down from the top like the real ones (heads-up on the high-importance channel).
    tap "Run notification"
    sleep 1
    shot 15n-run-notification 1
    adb shell cmd statusbar collapse >/dev/null 2>&1
  fi
  if [ "$page" = "Security" ]; then
    # The PIN: set in the bottom sheet (new PIN, then confirmation), lock now, a wrong PIN, the right one (the
    # screen under the lock must still be the Security page), then turn the PIN off again.
    tap "PIN code protection" && {
      shot 15q-pin-setup 2
      for k in 1 2; do tap "$k"; done
      shot 15q1a-pin-two 1
      # Four digits go on to the repeat by themselves, a moment later (the last dot is drawn first).
      for k in 3 4; do tap "$k"; done
      shot 15q1b-pin-four 1
      sleep 1
      shot 15q2-pin-confirm 1
      for k in 1 2 3 4; do tap "$k"; done
      shot 15q3-pin-typed 0
      sleep 2
      shot 15q4-pin-on 2
      tap "Lock now" && {
        shot 15q5-lock-screen 2
        for k in 1 1 1 1; do tap "$k"; done
        shot 15q6-wrong-pin 0
        # After the shake every dot must be empty (red) and the next digit must count as the first: one dot filled, not two.
        shot 15q6a-wrong-pin-later 1
        tap "2" && shot 15q6b-first-digit-after-wrong 1
        tap "Backspace"
        shot 15q6c-after-backspace 1
        for k in 1 2 3 4; do tap "$k"; done
        shot 15q7-unlocked 3
        tap "PIN code protection" && {
          shot 15q8-pin-turn-off 2
          for k in 1 2 3 4; do tap "$k"; done
          sleep 2
          shot 15q9-pin-off 2
        }
      }
    }
  fi
  back
done
# The settings that change how screens look, each seen on and off: the names under the bottom navigation (never / selected only / always),
# the categories in one column, the category selection in one column. Each helper starts on "Settings" and ends on the tab "More".
nav_labels() { # $1 the option, $2 the shot name
  tap "Settings"
  tap "Styles and elements" && tap "Bottom navigation" && tap "Element names" && tap "$1"
  back; back; back; sleep 1
  shot "$2" 2
}
elements_switch() { # $1 the switch
  tap "Settings"
  tap "Styles and elements" && tap "Elements" && tap "Categories" && tap "$1"
  back; back; back; back; sleep 1
}
back
nav_labels "Never show" 15t1-nav-labels-never
nav_labels "Show only for selected" 15t2-nav-labels-selected
nav_labels "Always show" 15t3-nav-labels-always
elements_switch "Categories in one column"
tap "Categories" && shot 15t4-categories-one-column 3
tap "More"
elements_switch "Categories in one column"
tap "Categories" && shot 15t5-categories-two-columns 3
tap "More"
elements_switch "Category selection in one column"
tap "Operations"; sleep 2
tap "New operation" && tap "Food" && sleep 3 && tap "Category" && shot 15t6-picker-one-column 3
# Two backs: the selection closes, then the editor (a third would leave the application).
back; back
tap "More" || { adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1; sleep 5; tap "More"; }
elements_switch "Category selection in one column"
# The other pages of "More", for a side by side look with the first application.
more_page() { # page, shot name
  tap "$1" && shot "$2" 3
}
tap "More"
for pair in "Profile:15p-profile" "Shared access:15p-shared-access" "Instructions:15p-instructions" "Support:15p-support" "About our team:15p-about" "Privacy policy:15p-privacy-policy" "Terms of use:15p-terms"; do
  name="${pair%%:*}"
  # The last entries of the list are below the first screen.
  case "$name" in "Privacy policy"|"Terms of use") adb shell input swipe 540 1800 540 700 300; sleep 1;; esac
  tap "$name" || continue
  shot "${pair##*:}" 3
  if [ "$name" = "Instructions" ]; then tap "Operations" && { shot 15p-instructions-operations 2; back; }; fi
  if [ "$name" = "Support" ]; then tap "Report a bug" && { shot 15p-support-bug 2; back; }; fi
  back
done
adb shell input swipe 540 700 540 1800 300; sleep 1
tap "Settings"
for i in 1 2 3; do adb shell input swipe 540 1800 540 700 300; sleep 1; done
tap "Exchange rates"
shot 15-Exchange-rates 3
back
back
tap "Operations"
sleep 2
tap "Food, Cash, 125 USD"
sleep 2
shot 16-editor 3
tap "Select date"
shot 16b-calendar 2
tap "Cancel"
tap "Attachment"
shot 16c-photo-menu 2
# Photos. Three files are put on the phone: a text file named like a picture and a file over the size limit
# (each must be refused with an explanation), and a real picture, which is attached, saved with the operation
# and seen again as a paper clip in the list. They are picked through "Choose from gallery".
FIXTURES="$(cd "$(dirname "$0")" && pwd)/fixtures"
adb push "$FIXTURES/receipt.jpg" /sdcard/Download/receipt.jpg >/dev/null 2>&1
echo "this is not a picture" > /tmp/notes.jpg && adb push /tmp/notes.jpg /sdcard/Download/notes.jpg >/dev/null 2>&1
head -c 17000000 /dev/zero > /tmp/huge.png && adb push /tmp/huge.png /sdcard/Download/huge.png >/dev/null 2>&1
# A pushed file is not listed by the system picker until the media store knows it.
for f in receipt.jpg notes.jpg huge.png; do
  adb shell am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d "file:///sdcard/Download/$f" >/dev/null 2>&1
done
sleep 3
pick_photo() { # file name, shot name: opens the picker from the open menu and chooses the file
  tap "Choose from gallery" || return 1
  sleep 3; shot "$2-picker" 1
  tap "$1" || { tap "Show roots" && tap "Downloads" && { tap "List view"; shot "$2-downloads" 2; tap "$1"; }; } || { log "picker: $1 NOT FOUND"; back; return 1; }
  shot "$2" 4
}
PHOTO_OK=0
if pick_photo notes.jpg 16d-photo-not-a-picture; then tap "OK"; fi
if pick_photo huge.png 16e-photo-too-large; then tap "OK"; fi
if pick_photo receipt.jpg 16f-photo-attached; then
  tap "Open photo" && { shot 16g-photo-viewer 2; back; }
  tap "Save operation" && PHOTO_OK=1
  tap "Operations" || true
  shot 16h-operations-with-clip 3
fi
if [ "$PHOTO_OK" = 0 ]; then back; back; fi
# Gestures: a swipe over the operations moves to the previous period; a long press on a row starts
# the selection.
tap "Operations"
sleep 2
adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb pull /sdcard/ui.xml /tmp/ui.xml >/dev/null 2>&1
xy=$(python3 - <<'PY'
import re, xml.etree.ElementTree as ET
for n in ET.parse("/tmp/ui.xml").iter("node"):
    if n.get("content-desc") == "Food, Cash, 125 USD":
        a, b, c, d = map(int, re.findall(r"\d+", n.get("bounds")))
        print((a + c) // 2, (b + d) // 2); break
PY
)
log "long press at: $xy"
[ -n "$xy" ] && adb shell input swipe $xy $xy 900
shot 18-long-press-selection 3
has "Selected" 18-long-press-selection
tap "More"
shot 18b-bulk-edit 2
back
# (the selection is closed again, then the swipes)
tap "Exit selection"
adb shell input swipe 200 1500 900 1500 250
shot 17-swipe-period 3
# Half a swipe, finger still down: the neighbouring period must already be drawn.
adb shell input motionevent DOWN 950 1500; adb shell input motionevent MOVE 800 1500; adb shell input motionevent MOVE 600 1505; adb shell input motionevent MOVE 520 1505
shot 17a-half-swipe 1
adb shell input motionevent MOVE 900 1500; adb shell input motionevent UP 900 1500; sleep 1
adb shell input swipe 900 1500 200 1500 250
shot 17b-swipe-back 3
# The long press once more after the swipes (only looked at).
adb shell input swipe $xy $xy 900
shot 18c-long-press-after-swipes 3
grep -q 'text="Selected' "$OUT/18c-long-press-after-swipes.xml" && log "long press after swipes: works" || log "long press after swipes: NOT working"
# A tap after the swipes must still open the operation.
grep -q 'text="Selected' "$OUT/18c-long-press-after-swipes.xml" || { adb shell input tap $xy; shot 18d-tap-after-swipes 3; grep -q 'Click on the value to edit' "$OUT/18d-tap-after-swipes.xml" && log "tap after swipes: works" || log "tap after swipes: NOT working"; back; }
tap "Exit selection"
tap "November 2026"
shot 19-period-dialog 2
back
# Swipes recorded on video (looked at frame by frame): the underline of the accounts tabs must move with the
# finger, and a period swipe on the categories must never show the period it left again for a moment.
record() { adb shell "screenrecord --time-limit $2 /sdcard/$1.mp4" >/dev/null 2>&1 & REC=$!; sleep 1; }
stop_record() { wait $REC 2>/dev/null; sleep 1; adb pull "/sdcard/$1.mp4" "$OUT/$1.mp4" >/dev/null 2>&1 && log "video: $1.mp4" || log "video: $1 not recorded"; }
tap "Accounts"
record 19a-accounts-tabs-swipe 8
adb shell input motionevent DOWN 950 1500; adb shell input motionevent MOVE 800 1500; adb shell input motionevent MOVE 600 1505; adb shell input motionevent MOVE 520 1505
shot 19a-accounts-half-swipe 1
adb shell input motionevent MOVE 300 1505; adb shell input motionevent UP 300 1505; sleep 1.5
adb shell input swipe 200 1500 950 1500 250; sleep 1.5
stop_record 19a-accounts-tabs-swipe
tap "Categories"
sleep 2
record 19b-categories-period-swipes 12
for i in 1 2 3; do adb shell input swipe 200 1300 950 1300 200; sleep 1.2; done
for i in 1 2 3; do adb shell input swipe 950 1300 200 1300 200; sleep 1.2; done
stop_record 19b-categories-period-swipes
# The Data section: saved backups (make one, open it: what merge and replace would do), the data
# file, the import with its example, the export and its preview, the ways to delete.
tap "More"
tap "Data"
shot 20-data 2
has "Saved backups" 20-data
tap "Saved backups"
tap "Create a backup"
shot 20a-backups 2
has "Local backup" 20a-backups
tap "Local backup"
shot 20b-restore 3
has "Merge data" 20b-restore
adb shell input swipe 500 1600 500 500 300
shot 20c-restore-scrolled 2
back
back
tap "Data file"
shot 20d-data-file 2
back
tap "Import data"
shot 20e-import 2
tap "View example"
shot 20f-import-example 2
back
back
tap "Export data"
shot 20g-export 3
has "All time" 20g-export
tap "Preview"
shot 20h-export-preview 6
back
tap "Detailed transactions"
tap "Preview"
shot 20h2-export-detail 6
back
tap "CSV file"
tap "Preview"
shot 20h3-export-csv 3
back
back
tap "Delete my data"
shot 20i-deletion 2
tap "Delete operations"
shot 20j-delete-dialog 2
has "Create a backup first" 20j-delete-dialog
tap "Cancel"
back
back
# Layout under other system settings: three-button navigation, a large font, a denser display.
# (Looked at by a person: screenshots only.)
tap "Accounts"
adb shell cmd overlay enable com.android.internal.systemui.navbar.threebutton >/dev/null 2>&1; sleep 4
shot 09-three-buttons 3
adb shell settings put system font_scale 1.3; sleep 3
shot 10-large-font 3
adb shell settings put system font_scale 1.0
adb shell wm density 520; sleep 3
shot 11-dense 3
adb shell wm density reset
adb shell cmd overlay enable com.android.internal.systemui.navbar.gestural >/dev/null 2>&1; sleep 3
adb shell pidof $PKG > "$OUT/pid.txt" && log "OK: running" || { log "FAIL: not running"; FAILED=1; }
adb logcat -d -b crash > "$OUT/crash.txt" 2>&1
adb logcat -d -s ReactNativeJS:V > "$OUT/js-log.txt" 2>&1

if grep -q "FATAL\|AndroidRuntime" "$OUT/crash.txt"; then log "FAIL: crash (see crash.txt)"; FAILED=1; fi
log "result: $([ $FAILED = 0 ] && echo passed || echo failed)"
exit $FAILED
