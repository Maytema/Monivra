// The period bar (js/ui/period-picker.js `periodBar`): arrows to the neighbouring periods and the
// title that opens the dialog "Time interval". "All time" has no neighbours, so the arrows are dimmed.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import Reanimated, { Extrapolation, interpolate, useAnimatedStyle, type SharedValue } from "react-native-reanimated";
import { Pressable } from "../ui/pressable.tsx";
import { canShiftPeriod, periodBounds, shiftPeriod } from "../domain/periods.ts";
import type { Period } from "../domain/periods.ts";
import { useLedgerView, usePalette, useT } from "../ui/app-context.tsx";
import { Icon } from "../ui/kit.tsx";
import { openCalendar } from "../ui/calendar-sheet.tsx";
import { openPeriodDialog } from "../ui/period-dialog.tsx";
import { usePagerMotion, type PagerMotion } from "../ui/pager-motion.ts";
import { PeriodDeck, type PlaceholderShape } from "../ui/period-deck.tsx";
import { periodTitle } from "../ui/period-title.ts";
import { getView, setView, useViewPeriodWhile } from "./ui-state.ts";
import { useNavigation } from "expo-router";

export { periodTitle };

// The shared period, followed only while this screen is in front. The tabs Operations, Categories and Statistics
// share the period; a tab that is not shown is frozen, but React still draws its frozen part in the gaps between
// the shown one's work: each swipe in Categories or Statistics drew the hidden Operations pages again, taking the
// JavaScript thread from the screen being swiped.
// A hidden screen keeps the period it had and takes the current one when it is shown again (`caughtUp` then tells
// the pager to go there at once, without sliding).
function useScreenPeriod(): { period: Period; caughtUp: boolean } {
  // (Outside a navigator — none today — the screen counts as in front.)
  let navigation: { isFocused(): boolean; addListener(event: "focus" | "blur", fn: () => void): () => void } | null = null;
  try {
    navigation = useNavigation();
  } catch {
    navigation = null;
  }
  // Whether the screen is in front is read while rendering, not taken from the focus event: a tab shown again is drawn
  // for the first time after it unfreezes, and the event comes a frame later, so its first frame had the old period and
  // the date then jumped. The events only make the screen draw again (when it is left, and when it is shown).
  const [, redraw] = useState(0);
  // Set by the blur event itself (an event runs even while the screen is frozen, a render does not), cleared once the screen has
  // been drawn in front again.
  const left = useRef(false);
  useEffect(() => {
    if (!navigation) return;
    const off = [
      navigation.addListener("focus", () => redraw((n) => n + 1)),
      navigation.addListener("blur", () => {
        left.current = true;
        redraw((n) => n + 1);
      }),
    ];
    return () => off.forEach((f) => f());
  }, [navigation]);
  let front = true;
  try {
    front = navigation ? navigation.isFocused() : true;
  } catch {
    front = true;
  }
  const live = useViewPeriodWhile(front);
  const kept = useRef<Period>(live ?? getView().period);
  const caughtUp = front && left.current && live !== kept.current;
  useEffect(() => {
    if (front) left.current = false;
  });
  if (live) kept.current = live;
  return { period: kept.current, caughtUp };
}

// While a swipe moves the pages, the titles move along between the arrows and fade out before they reach them; the arrows stay where they
// are. A title belongs to ITS OWN page: it stands at that page's place (page number times the width of the room) and its opacity comes from how far
// the pages' offset (`x`, on the UI thread) is from that page. Nothing about a title depends on how many moves React has drawn, so the text of
// a title and its place are always from the same draw: after a move the offset is put back and the title of the new page is simply the one at the
// centre, with no moment in which the title of the old page is shown for the new one (or no title at all).
// Titles drawn on each side of the page nearest to the scroll view: a quick run of swipes takes the pages several places ahead of what React has
// drawn, and a title that is not there yet is a blank or a number that is not the one the bar is on.
export const TITLE_REACH = 3;
function MovingTitles({ motion, room, children }: { motion: PagerMotion; room: number; children: ReactNode[] }) {
  const { x, base, width: w } = motion;
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: (x.value * room) / w }] }), [room, w]);
  return (
    <Reanimated.View style={[{ position: "absolute", left: 0, top: 0, bottom: 0, width: room }, slide]}>
      {children.map((child, i) => (
        <Fade key={base + i - TITLE_REACH} page={base + i - TITLE_REACH} x={x} w={w} room={room}>
          {child}
        </Fade>
      ))}
    </Reanimated.View>
  );
}
// The title of page `page` is fully shown while the offset has that page at the centre and gone when the page is 0.45 of a page away.
function Fade({ page, x, w, room, children }: { page: number; x: SharedValue<number>; w: number; room: number; children: ReactNode }) {
  const style = useAnimatedStyle(() => ({ opacity: interpolate(Math.abs(-x.value / w - page), [0, 0.45], [1, 0], Extrapolation.CLAMP) }), [page, w]);
  return <Reanimated.View style={[{ position: "absolute", top: 0, bottom: 0, left: page * room, width: room, justifyContent: "center" }, style]}>{children}</Reanimated.View>;
}

// `dayPicker`: the title opens the calendar and the period of the same kind around the chosen day is
// shown (the budgets of the first application, period-picker.js dayPicker).
export function PeriodBar({ dayPicker = false }: { dayPicker?: boolean } = {}) {
  const data = useLedgerView();
  const p = usePalette();
  const t = useT();
  const { period } = useScreenPeriod();
  const motion = usePagerMotion();
  const [room, setRoom] = useState(0);
  const fixed = !canShiftPeriod(period);
  // Paging (arrows, swipes) is not the person acting: the empty-state pictures keep replaying (ui/quiet.ts). Picking in the dialog is.
  const shift = (n: 1 | -1) => setView({ period: shiftPeriod(period, n, data.settings) }, false);
  const arrow = (n: 1 | -1, icon: string, label: string) => (
    <Pressable accessibilityRole="button" accessibilityLabel={t.t(label)} disabled={fixed} onPress={() => shift(n)} style={{ width: 42, height: 42, alignItems: "center", justifyContent: "center", opacity: fixed ? 0.4 : 1 }}>
      <Icon name={icon} size={22} color={p.ink} />
    </Pressable>
  );
  const title = (shown: Period) => (
    <View style={{ width: room || undefined, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 }}>
      <Text numberOfLines={1} style={{ color: p.ink, fontSize: 15 }}>
        {periodTitle(shown, t, data.settings)}
      </Text>
      {/* Every title has the arrow: the neighbour that a swipe brings to the middle looks the same before and
          after the move is taken over by React (no arrow popping in a few frames later). */}
      <Icon name="down" size={14} color={p.ink} />
    </View>
  );
  // While a swipe moves the pages, the titles move along between the arrows and fade out before they
  // reach them; the arrows stay where they are. The titles are placed by the pager's count of moves and follow
  // its offset on the native side, so after a move nothing is put back (no flash of the previous title).
  let titles: ReactNode = title(period);
  if (motion && room && !fixed) {
    // The titles of the pages around the one nearest to the scroll view, each the period of ITS OWN page: `period` is the settled one, and the page
    // `lead` places from it (the scroll view runs ahead of the settled page during a quick run of swipes) is that many periods away.
    const lead = motion.base - motion.settled;
    const around = (n: number): Period => {
      let q = period;
      for (let i = 0; i < Math.abs(n); i++) q = shiftPeriod(q, n > 0 ? 1 : -1, data.settings);
      return q;
    };
    titles = (
      <MovingTitles motion={motion} room={room}>
        {Array.from({ length: TITLE_REACH * 2 + 1 }, (_, i) => title(around(lead + i - TITLE_REACH)))}
      </MovingTitles>
    );
  }
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4, height: 46, paddingHorizontal: 12 }}>
      {arrow(-1, "left", "Previous period")}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={periodTitle(period, t, data.settings)}
        onPress={() => (dayPicker ? openCalendar(period.anchor, (day) => setView({ period: { ...period, anchor: day } })) : openPeriodDialog(period, (next) => setView({ period: next })))}
        onLayout={(e: { nativeEvent: { layout: { width: number } } }) => setRoom(e.nativeEvent.layout.width)}
        style={{ flex: 1, minHeight: 40, overflow: "hidden", alignItems: "center", justifyContent: "center" }}
      >
        {titles}
      </Pressable>
      {arrow(1, "right", "Next period")}
    </View>
  );
}

// The pages of a screen with a period: the period before, this one and the one after, drawn side by side,
// with the period bar (and whatever else stays in place) above them.
export function PeriodPager({ header, render, shape }: { header?: ReactNode; render: (period: Period) => ReactNode; shape?: PlaceholderShape }) {
  const data = useLedgerView();
  const { period, caughtUp } = useScreenPeriod();
  // The pager names its pages by a key; the periods it was given are kept by their keys to be drawn.
  const known = useRef(new Map<string, Period>());
  // A page is named by what it shows (its kind and its first and last day), not by its anchor day: the same month
  // reached by swipes from either side has different anchors (a 31st moves to the 30th and stays there), and a name
  // that differed made the pager take the period for a jump from outside and lay all its pages out again.
  const keyOf = (x: Period): string => {
    const key = `${x.mode}:${periodBounds(x, data.settings).join("~")}`;
    if (!known.current.has(key) || x === period) known.current.set(key, x);
    return key;
  };
  const periodOf = (key: string): Period => known.current.get(key) ?? period;
  // A page is given the same Period object for as long as its key stays: the swipe made the period of the page it
  // landed on again (the real current period replaces the one the neighbour was drawn with, same days, a new object),
  // every page memoised on the period drew again — rows, days, the list laid out once more. The days of a page are what its key names, so the first object stays.
  const shownAs = useRef(new Map<string, Period>());
  const pageOf = (key: string): Period => {
    const next = periodOf(key);
    const before = shownAs.current.get(key);
    if (before) return before;
    if (shownAs.current.size > 300) shownAs.current.clear();
    shownAs.current.set(key, next);
    return next;
  };
  const settings = data.settings;
  const pages = {
    current: keyOf(period),
    instant: caughtUp,
    step: (key: string, n: 1 | -1) => {
      const shown = periodOf(key);
      return canShiftPeriod(shown) ? keyOf(shiftPeriod(shown, n, settings)) : null;
    },
    header,
    render: (key: string) => render(pageOf(key)),
    onMove: (steps: number) => {
      let next = getView().period;
      for (let i = 0; i < Math.abs(steps); i++) next = shiftPeriod(next, steps > 0 ? 1 : -1, settings);
      setView({ period: next }, false);
    },
  };
  return <PeriodDeck {...pages} shape={shape} />;
}
