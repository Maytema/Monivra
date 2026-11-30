// Pieces that make the first application recognisable, built from the same measures as its CSS
// (components.css, accounts.css): the header block ("hero"), the strip of tabs, section labels,
// the tinted badge, the progress meter and the round action tiles of a sheet.
import { useCoachTarget } from "./coach.tsx";
import { RollingFigure } from "./rolling.tsx";
import { createContext, memo, startTransition, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Text, View, type NativeScrollEvent, type NativeSyntheticEvent, type StyleProp, type TextStyle } from "react-native";
import { Pressable } from "./pressable.tsx";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useMoney, usePalette, useT } from "./app-context.tsx";
import { Icon } from "./kit.tsx";
import { usePagerMotion, WIDE_RETENTION } from "./pager-motion.ts";
import type { PagerMotion } from "./pager-motion.ts";
import Reanimated, { Easing as REasing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { fabAt, fabStart, trackFab } from "./fab-collapse.ts";
import { alpha, chrome, mix } from "./theme.ts";
import { lab } from "../platform/lab-flags.ts";
import { useLabRegister } from "./lab-hooks.ts";

// Header of a root screen: a caption with the eye, the figure, and one round action at the right.
// It starts below the status bar (the application is drawn edge to edge).
export function Hero({
  caption,
  figure,
  hidden,
  onToggleHidden,
  actionIcon,
  actionLabel,
  onAction,
  below,
}: {
  caption: string;
  figure: ReactNode;
  hidden: boolean;
  onToggleHidden: () => void;
  actionIcon?: string;
  actionLabel?: string;
  onAction?: () => void;
  below?: ReactNode;
}) {
  const p = usePalette();
  const t = useT();
  const insets = useSafeAreaInsets();
  // Speed-check lab: the eye drawn (the time from the tap to this line is what the person waits for), and the autotest's way to press it.
  useLayoutEffect(() => console.log(`[perf] eye hidden ${hidden}`), [hidden]);
  useLabRegister("eye", () => onToggleHidden());
  return (
    <View style={{ paddingTop: insets.top + 12, paddingBottom: 8, alignItems: "center", backgroundColor: p.bg }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t.t("Toggle balance visibility")}
        accessibilityState={{ selected: hidden }}
        onPress={onToggleHidden}
        squish={0.94}
        style={{ flexDirection: "row", alignItems: "center", gap: 7, minHeight: 30, paddingHorizontal: 10, borderRadius: 10 }}
      >
        <Text style={{ color: p.ink, fontSize: 13 }}>{t.t(caption)}</Text>
        <Icon name={hidden ? "eye" : "eyeOpen"} size={16} color={p.ink} />
      </Pressable>
      {figure}
      {actionIcon && onAction ? (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t.t(actionLabel ?? actionIcon)}
        onPress={onAction}
        style={({ pressed }) => ({
          position: "absolute",
          top: insets.top + 19,
          right: 12,
          width: 42,
          height: 42,
          borderRadius: 21,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: pressed ? p.soft : "transparent",
        })}
      >
        <Icon name={actionIcon} size={24} color={p.ink} />
      </Pressable>
      ) : null}
      {below}
    </View>
  );
}

// The strip of tabs under a header: the open one has a thick accent line (components.css .tabs).
// `followPager`: the tabs are the pages of the Pager they sit in (its header) — the underline then moves with
// the finger during a swipe, as in the first application (js/app/swipe.js tabs-progress), not after it.
export function TopTabs<T extends string>({ tabs, active, onChange, followPager = false }: { tabs: readonly { id: T; label: string }[]; active: T; onChange: (id: T) => void; followPager?: boolean }) {
  const p = usePalette();
  const t = useT();
  const motion = usePagerMotion();
  const [room, setRoom] = useState(0);
  const moving = followPager && motion && room > 0;
  const index = Math.max(0, tabs.findIndex((tab) => tab.id === active));
  const tabWidth = room / Math.max(1, tabs.length);
  return (
    <View onLayout={(e: { nativeEvent: { layout: { width: number } } }) => setRoom(e.nativeEvent.layout.width)} style={{ flexDirection: "row", borderBottomWidth: 1, borderBottomColor: p.line }}>
      {tabs.map((tab) => (
        <Pressable
          key={tab.id}
          accessibilityRole="tab"
          accessibilityState={{ selected: tab.id === active }}
          onPress={() => onChange(tab.id)}
          style={{ flex: 1, height: 48, alignItems: "center", justifyContent: "center", borderBottomWidth: 3, borderBottomColor: !moving && tab.id === active ? p.accent : "transparent", marginBottom: -1 }}
        >
          <Text style={{ color: p.ink, fontSize: 14, fontWeight: tab.id === active ? "600" : "500" }}>{t.t(tab.label)}</Text>
        </Pressable>
      ))}
      {moving ? <Underline motion={motion} tabWidth={tabWidth} left={(index - motion.base) * tabWidth} color={p.accent} /> : null}
    </View>
  );
}

// The line under the open tab while a swipe moves the pages. Placed by the pager's count of moves, moved by its offset: −offset / page width tabs.
function Underline({ motion, tabWidth, left, color }: { motion: PagerMotion; tabWidth: number; left: number; color: string }) {
  const { x, width } = motion;
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: (-x.value * tabWidth) / width }] }), [tabWidth, width]);
  return <Reanimated.View pointerEvents="none" style={[{ position: "absolute", bottom: -1, height: 3, width: tabWidth, left, backgroundColor: color }, style]} />;
}

// A title of a group, with its total at the right (components.css .section-label).
export function SectionLabel({ title, right, first = false }: { title: string; right?: ReactNode; first?: boolean }) {
  const p = usePalette();
  const t = useT();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 30, marginTop: first ? 12 : 23, marginBottom: 14 }}>
      <Text style={{ color: p.ink, fontSize: 17 }}>{t.t(title)}</Text>
      {right}
    </View>
  );
}

// The coloured square with an icon (components.css .badge): a light tint of the colour, the icon in it.
export function ToneBadge({ icon, color, size = 48, iconSize, radius = 9 }: { icon: string; color: string; size?: number; iconSize?: number; radius?: number }) {
  const p = usePalette();
  return (
    <View style={{ width: size, height: size, borderRadius: radius, alignItems: "center", justifyContent: "center", backgroundColor: mix(color, p.bg, 0.12) }}>
      <Icon name={icon} size={iconSize ?? Math.round(size * 0.52)} color={color} />
    </View>
  );
}

// A thin outline with a fill set a little inside it, like a charging cell (components.css .meter).
export function Meter({ percent, owed = false, height = 12 }: { percent: number; owed?: boolean; height?: number }) {
  const p = usePalette();
  const tone = owed ? mix(p.negative, p.bg, 0.78) : p.positive;
  const share = Math.max(0, Math.min(100, percent));
  return (
    <View style={{ flex: 1, minWidth: 24, height, padding: 2, borderWidth: 1.5, borderColor: alpha(tone, 0.75), borderRadius: 999 }}>
      <View style={{ width: `${share}%`, height: "100%", borderRadius: 999, backgroundColor: tone }} />
    </View>
  );
}

// A round action of a sheet: a tinted tile with an icon and its name under it.
const Columns = createContext(3);
export function ActionTile({ icon, label, tone, onPress }: { icon: string; label: string; tone: string; onPress: () => void }) {
  const p = usePalette();
  const t = useT();
  const columns = useContext<number>(Columns);
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={{ width: `${100 / columns}%`, alignItems: "center", gap: 8, paddingBottom: 30 }}>
      <View style={{ width: 56, height: 56, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: alpha(tone, 0.18) }}>
        <Icon name={icon} size={26} color={tone} />
      </View>
      <Text style={{ color: p.ink, fontSize: 14, lineHeight: 17, textAlign: "center" }}>{t.t(label)}</Text>
    </Pressable>
  );
}

// The grid of action tiles of a sheet (accounts.css .sheet-actions): three in a row; the operation
// sheet has two (Delete, Duplicate), each in half of the width (OP 005).
export function ActionGrid({ children, columns = 3 }: { children: ReactNode; columns?: number }) {
  return (
    <Columns.Provider value={columns}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", paddingTop: 24, paddingHorizontal: 4, marginBottom: -8 }}>{children}</View>
    </Columns.Provider>
  );
}

// Anything drawn from amounts (a string inside someone else's Text, a label, a whole element): drawn again by itself when the eye hides
// or shows the figures, while the screen that holds it is not. A screen never calls useMoney() itself.
export function WithMoney({ children }: { children: (money: ReturnType<typeof useMoney>) => ReactNode }) {
  const money = useMoney();
  return <>{children(money)}</>;
}

// The overall balance in the header of a root screen (rolls when the figure changes), masked by the eye.
export function HeroFigure({ value, currency }: { value: number; currency: string }) {
  const money = useMoney();
  const p = usePalette();
  return <RollingFigure text={money(value, currency, true)} color={p.ink} />;
}

// One line of text made from amounts, drawn again by itself when the eye hides or shows the figures: the row that holds it
// does not know about the masking (the 5 pages of Operations with their rows were drawn again at every tap on the eye).
export function MoneyLine({ children, style }: { children: (money: ReturnType<typeof useMoney>) => string; style?: StyleProp<TextStyle> }) {
  const money = useMoney();
  return <Text style={style}>{children(money)}</Text>;
}

// An amount in the default currency, coloured by its sign, drawn again by itself on the eye.
export function MoneyAmount({ value, size = 18, style, currency, balance }: { value: number; size?: number; style?: StyleProp<TextStyle>; currency?: string; balance?: boolean }) {
  const money = useMoney();
  return <MoneyText text={money(value, currency, balance)} value={value} size={size} style={style} />;
}

export function MoneyText({ text, value, size = 18, style }: { text: string; value: number; size?: number; style?: StyleProp<TextStyle> }) {
  const p = usePalette();
  const color = value > 0 ? p.positiveInk : value < 0 ? p.negativeInk : p.muted;
  return <Text style={[{ color, fontSize: size, fontVariant: ["tabular-nums"] }, style]}>{text}</Text>;
}

// The floating "Add" button (css/fab.css) — the one button of every list that has it (operations, a
// category's or account's operations, scheduled payments): a tinted square with a plus; at the top of the
// list its name shows next to the plus, scrolled it shrinks to the plus alone, smoothly both ways. It sits
// above the tab bar (the scene ends there) at the design's gap from the edge.
export function Fab({ label, collapsed, onPress }: { label: string; collapsed: boolean; onPress: () => void }) {
  const p = usePalette();
  const t = useT();
  const [labelWidth, setLabelWidth] = useState(0);
  // Lab variant "fabsync": the name's width is read in the commit that draws the button (the element's own size, known at once in Fabric)
  // instead of waiting for the layout event, which reaches the JavaScript thread only when it is free.
  const measure = useRef<{ getBoundingClientRect?: () => { width: number } } | null>(null);
  useLayoutEffect(() => {
    if (!lab.fabsync) return;
    const w = Math.ceil(measure.current?.getBoundingClientRect?.().width ?? 0);
    if (w) {
      console.log("[perf] fab measured");
      setLabelWidth(w);
    }
  }, []);
  // The fold runs on the UI thread (a shared value and an animated style): a JavaScript thread that is busy does not make it stutter.
  const progress = useSharedValue(collapsed ? 0 : 1);
  useEffect(() => {
    console.log(`[perf] fab collapsed ${collapsed}`);
    progress.value = withTiming(collapsed ? 0 : 1, { duration: 280, easing: REasing.inOut(REasing.ease) });
  }, [collapsed, progress]);
  const fold = useAnimatedStyle(() => ({ width: progress.value * (labelWidth + 11), opacity: progress.value }), [labelWidth]);
  const fade = useAnimatedStyle(() => ({ opacity: progress.value }));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t.t("New operation")}
      onPress={onPress}
      style={{ position: "absolute", right: chrome.edgeGap, bottom: chrome.edgeGap, height: chrome.fab, paddingHorizontal: 18, borderRadius: 22, flexDirection: "row", alignItems: "center", backgroundColor: p.tint, elevation: 3 }}
    >
      {/* Until the name has been measured (a frame after the button, later when the JavaScript thread is busy) an open button takes the
          name's own width, so the name is there together with the button instead of arriving after it. */}
      <Reanimated.View style={[{ paddingRight: labelWidth ? 0 : 1, overflow: "hidden" }, labelWidth || collapsed ? fold : fade]}>
        <Text numberOfLines={1} style={{ marginRight: 10, color: p.ink, fontSize: 19, fontWeight: "600", width: labelWidth ? labelWidth + 1 : undefined }}>
          {t.t(label)}
        </Text>
      </Reanimated.View>
      {/* The name's own width, measured apart from the button (inside it, it would be squeezed to nothing while collapsed). */}
      <Text ref={(node) => { measure.current = node as unknown as typeof measure.current; }} pointerEvents="none" onLayout={(e) => { if (!(lab.fabsync && labelWidth)) console.log("[perf] fab measured"); setLabelWidth(Math.ceil(e.nativeEvent.layout.width)); }} style={{ position: "absolute", opacity: 0, fontSize: 19, fontWeight: "600" }}>
        {t.t(label)}
      </Text>
      <Icon name="plus" size={26} color={p.ink} />
    </Pressable>
  );
}

// The Add button of a list: `onScroll` goes to the list (or `feed` with the offset, for a list that reports it itself), `collapsed` to the button. One rule
// for all of them (ui/fab-collapse.ts). `settle(y)`: the list that has just come in front, whose own offset says how the button stands.
export function useFabCollapse(): { collapsed: boolean; onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => void; feed: (y: number) => void; settle: (y: number) => void } {
  const [collapsed, setCollapsed] = useState(false);
  const track = useRef(fabStart);
  const put = useCallback((next: typeof fabStart) => {
    track.current = next;
    setCollapsed(next.collapsed);
  }, []);
  const feed = useCallback((y: number) => put(trackFab(track.current, y)), [put]);
  const settle = useCallback((y: number) => put(fabAt(y)), [put]);
  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => feed(e.nativeEvent.contentOffset.y), [feed]);
  return { collapsed, onScroll, feed, settle };
}

// Two tabs as one segmented block (the page "Change categories", CT 005): a tinted band, the open tab
// lifted on a light card.
export function SegmentTabs<T extends string>({ tabs, active, onChange }: { tabs: readonly { id: T; label: string }[]; active: T; onChange: (id: T) => void }) {
  const p = usePalette();
  const t = useT();
  return (
    <View style={{ flexDirection: "row", gap: 5, backgroundColor: p.nav, borderRadius: 13, marginHorizontal: 16, marginTop: 4, marginBottom: 6, padding: 8 }}>
      {tabs.map((tab) => {
        const on = tab.id === active;
        return (
          <Pressable key={tab.id} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => onChange(tab.id)} style={{ flex: 1, height: 48, alignItems: "center", justifyContent: "center", borderRadius: 11, backgroundColor: on ? p.bg : "transparent" }}>
            <Text style={{ color: on ? p.ink : p.muted, fontSize: 17 }}>{t.t(tab.label)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// The two sums of the categories and statistics tabs (components.css .sum-tabs): the chosen one is
// lifted, the other one is muted; expenses in red, incomes in green.
// `tinted` is the statistics look: the open tab takes the colour of its type.
export function SumTabs({ active, expense, income, onChange, tinted = false }: { active: "expense" | "income"; expense: ReactNode; income: ReactNode; onChange: (type: "expense" | "income") => void; tinted?: boolean }) {
  const p = usePalette();
  const t = useT();
  // The press is shown at once; the heavy part (the tiles or charts of the other type) is drawn as a
  // transition, so the touch never waits for it and a quick second touch is not queued behind it.
  const coach = useCoachTarget("sum-tabs");
  const [shown, setShown] = useState(active);
  useEffect(() => setShown(active), [active]);
  // Speed-check lab: the press drawn, and the heavy part (the other type's tiles and charts) drawn.
  useLayoutEffect(() => console.log(`[perf] sum shown ${shown}`), [shown]);
  useLayoutEffect(() => console.log(`[perf] sum content ${active}`), [active]);
  useLabRegister("sum", () => choose(shown === "expense" ? "income" : "expense"));
  const choose = (type: "expense" | "income") => {
    setShown(type);
    startTransition(() => onChange(type));
  };
  const tab = (type: "expense" | "income", label: string, text: ReactNode) => {
    const on = shown === type;
    const tint = type === "expense" ? p.negative : p.positive;
    return (
      <Pressable
        key={type}
        accessibilityRole="tab"
        accessibilityState={{ selected: on }}
        onPress={() => choose(type)}
        style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 3, paddingVertical: 8, borderRadius: 12, borderWidth: 1, borderColor: on && tinted ? tint : "transparent", backgroundColor: on ? (tinted ? mix(tint, p.bg, 0.16) : p.bg) : "transparent" }}
      >
        <Text style={{ color: on ? p.ink : p.muted, fontSize: 14 }}>{t.t(label)}</Text>
        <Text style={{ color: type === "expense" ? p.negativeInk : p.positiveInk, opacity: on ? 1 : 0.6, fontSize: 21, marginTop: 7 }} numberOfLines={1}>
          {text}
        </Text>
      </Pressable>
    );
  };
  return <View ref={coach} collapsable={false} style={{ flexDirection: "row", gap: 5, backgroundColor: p.nav, borderRadius: 13, marginHorizontal: 16, marginTop: 9, marginBottom: 18, padding: 8, minHeight: 90 }}>{[tab("expense", "Expenses", expense), tab("income", "Incomes", income)]}</View>;
}

// A tile of a category (categories.css .cat-tile): badge, name, the sum of the period.
export const CategoryTile = memo(function CategoryTile({ icon, color, name, figure, tone, onPress, onLongPress, width = "48.5%" }: { icon: string; color: string; name: string; figure: ReactNode; tone: "pos" | "neg" | "muted"; onPress: () => void; onLongPress?: () => void; width?: `${number}%` }) {
  const p = usePalette();
  // A figure other than zero takes the colour of the category (CT 002), zero is muted.
  const ink = tone === "muted" ? p.muted : color;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      onLongPress={onLongPress}
      pressRetentionOffset={WIDE_RETENTION}
      style={{ width, minHeight: 60, flexDirection: "row", alignItems: "center", gap: 9, paddingVertical: 6, paddingHorizontal: 7, borderWidth: 1, borderColor: p.line, borderRadius: 12, backgroundColor: p.key }}
    >
      <ToneBadge icon={icon} color={color} size={42} iconSize={23} radius={10} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ color: p.ink, fontSize: 15, marginBottom: 2 }}>
          {name}
        </Text>
        <Text numberOfLines={1} style={{ color: ink, fontSize: 17 }}>
          {figure}
        </Text>
      </View>
    </Pressable>
  );
});
