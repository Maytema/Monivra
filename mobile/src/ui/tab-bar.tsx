// The bottom navigation bar of the first application (css/navbar.css): a tinted bar, an icon in a
// pill that is filled for the open tab, a label under it. It is drawn edge to edge, so its bottom
// padding is the larger of the design's minimum and the system's inset (gesture bar or three buttons).
import { useCallback, useEffect, useRef } from "react";
import { StyleSheet, Text, View } from "react-native";
import { GestureDetector, useTapGesture } from "react-native-gesture-handler";
import Reanimated, { useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLedgerPart, usePalette, useT } from "./app-context.tsx";
import { ICONS } from "./icon-paths.ts";
import { chrome } from "./theme.ts";
import { coachRef } from "./coach.tsx";
import { stopPictures } from "./picture-stop.ts";
import Svg, { Path, Rect } from "react-native-svg";

export const TABS = [
  { name: "index", title: "Accounts", icon: "wallet" },
  { name: "categories", title: "Categories", icon: "categories" },
  { name: "operations", title: "Operations", icon: "receipt" },
  { name: "statistics", title: "Statistics", icon: "stats" },
  { name: "more", title: "More", icon: "apps" },
] as const;

// All five icons are drawn the same way and at the same size; the open tab differs by its colour, its pill and a
// slightly heavier line. (A filled glyph changed the shape of the icons — the wallet and the receipt turned into
// solid blocks — and the icons no longer looked equally big.)
function TabIcon({ name, active, color }: { name: string; active: boolean; color: string }) {
  const heavy = name === "apps";
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={heavy ? 3.8 : active ? 2.1 : 1.7} strokeLinecap="round" strokeLinejoin="round">
      <Path d={ICONS[name] ?? ""} />
    </Svg>
  );
}

// The part of the navigator's props the bar uses (the navigator's own type lives in a package the
// application does not depend on directly).
interface TabBarProps {
  state: { index: number; routes: readonly { key: string; name: string }[] };
  descriptors: Record<string, { options: { tabBarStyle?: unknown } } | undefined>;
  emitter: { emit(event: { type: "tabPress"; target: string; canPreventDefault: true }): { defaultPrevented?: boolean } };
  navigateToTab: (routeKey: string) => void;
}

export function TabBar({ state, descriptors, emitter, navigateToTab }: TabBarProps) {
  const p = usePalette();
  const t = useT();
  const insets = useSafeAreaInsets();
  // Settings → Styles → Bottom navigation → Element names: the labels of all the tabs, of the open one only, or of none (the bar keeps its height).
  const labels = useLedgerPart((d) => d.settings.navLabels);
  // The tab asked for last. The bar is redrawn only after the new screen has been built (the first visit of a tab takes
  // a moment), and in that moment `state` still names the old tab. The decision to drop a press is made from what was
  // asked for AND what is shown: a tab is dropped only when it is both (a true repeat). A tab that is merely the pending
  // target is not dropped (re-asking it is harmless), and a stale `asked` never blocks going back: on a slow phone a
  // timer that rewrote `asked` after 1.5 s made the next press on the old tab "already asked" and lost it.
  // Tabs are told apart by name, not by route key: the keys in the navigator's state can change (the asked tab's key was missing
  // from `state.routes` at the second of two quick presses), the names do not.
  const asked = useRef(state.routes[state.index]?.name);
  const shown = useRef(state);
  shown.current = state;
  // The tab that is lit, kept on the UI thread (`lit`, the number of the tab): a touch on a tab lights it in the same frame, from the
  // gesture handler's own thread, whatever the JavaScript thread is doing (the first visit of a tab, a run of period swipes keep it busy for a
  // second, and a press that was only heard of then looked lost and was pressed again). The screen follows when the thread is free; the last
  // press wins.
  const lit = useSharedValue(state.index);
  // The tab asked for and not reached yet (its name), or null.
  const pending = useRef<string | null>(null);
  // The press that is current: a navigation waiting for its frame is dropped when a newer press came meanwhile, and the
  // route key is read from the latest state at that frame (a key captured when the bar was drawn can be stale).
  const pressSeq = useRef(0);
  useEffect(() => {
    const name = state.routes[state.index]?.name;
    // Take `asked` from the navigator only when no newer target is pending (nothing asked, or the asked tab was reached);
    // a slow navigation to B that commits after the person already asked for A must not overwrite A.
    if (asked.current === undefined || asked.current === name) asked.current = name;
    // The light follows the navigator only when it reached the tab that was asked for (or nothing is pending).
    if (pending.current === null || pending.current === name) {
      pending.current = null;
      lit.value = state.index;
    }
  }, [state.index, state.routes]); // eslint-disable-line react-hooks/exhaustive-deps
  // A touch on a tab (heard from the gesture handler, on the JavaScript thread; the tab is already lit): the screen is asked for.
  const doPress = (name: string, key: string) => {
    if (asked.current === name && shown.current.routes[shown.current.index]?.name === name) {
      pending.current = null;
      return;
    }
    // The picture of the screen being left stops now, before the new tab is built.
    stopPictures();
    const event = emitter.emit({ type: "tabPress", target: key, canPreventDefault: true });
    if (event.defaultPrevented) {
      pending.current = null;
      lit.value = shown.current.index;
      return;
    }
    asked.current = name;
    pending.current = name;
    const seq = ++pressSeq.current;
    requestAnimationFrame(() => {
      if (seq !== pressSeq.current) return;
      navigateToTab(shown.current.routes.find((r) => r.name === name)?.key ?? key);
      // Asked for the tab that is already shown: nothing will change, so nothing is pending.
      if (shown.current.routes[shown.current.index]?.name === name) pending.current = null;
    });
  };
  const latest = useRef(doPress);
  latest.current = doPress;
  const press = useCallback((name: string, key: string) => latest.current(name, key), []);
  // A screen hides the bar while it has its own actions there (the selection of operations).
  const current = state.routes[state.index];
  const style = current ? StyleSheet.flatten(descriptors[current.key]?.options.tabBarStyle as Parameters<typeof StyleSheet.flatten>[0]) : undefined;
  if (style?.display === "none") return null;
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        backgroundColor: p.nav,
        paddingTop: chrome.navPadTop,
        paddingBottom: Math.max(chrome.navMinBottom, insets.bottom),
        paddingLeft: insets.left,
        paddingRight: insets.right,
      }}
    >
      {state.routes.map((route, index) => {
        const tab = TABS.find((x) => x.name === route.name);
        if (!tab) return null;
        return <BarTab key={route.key} index={index} routeName={route.name} title={t.t(tab.title)} icon={tab.icon} selected={state.index === index} lit={lit} labels={labels} routeKey={route.key} onPress={press} />;
      })}
    </View>
  );
}

// One tab of the bar. The light (the pill, the open colour and the open label) is made of layers whose opacity follows `lit` on the UI
// thread; the touch is taken by the gesture handler and lights the tab at once (`onBegin`, the finger landing, as `onPressIn` did), then asks
// the JavaScript thread for the screen.
function BarTab({ index, routeName, routeKey, title, icon, selected, lit, labels, onPress }: { index: number; routeName: string; routeKey: string; title: string; icon: string; selected: boolean; lit: SharedValue<number>; labels: string; onPress: (name: string, key: string) => void }) {
  const p = usePalette();
  const on = useAnimatedStyle(() => ({ opacity: withTiming(lit.value === index ? 1 : 0, { duration: 90 }) }));
  const off = useAnimatedStyle(() => ({ opacity: withTiming(lit.value === index ? 0 : 1, { duration: 90 }) }));
  const quiet = labels === "active";
  const offLabel = useAnimatedStyle(() => ({ opacity: quiet ? 0 : withTiming(lit.value === index ? 0 : 1, { duration: 90 }) }));
  const tap = useTapGesture({
    onBegin: () => {
      "worklet";
      lit.value = index;
      scheduleOnRN(onPress, routeName, routeKey);
    },
  });
  const layer = { position: "absolute" as const, left: 0, top: 0, right: 0, bottom: 0, alignItems: "center" as const, justifyContent: "center" as const };
  return (
    <GestureDetector gesture={tap}>
      <View
        accessible
        accessibilityRole="tab"
        accessibilityState={{ selected }}
        accessibilityLabel={title}
        onAccessibilityTap={() => onPress(routeName, routeKey)}
        style={{ flex: 1, minWidth: 0, minHeight: chrome.navItem, alignItems: "center", justifyContent: "center", gap: 4 }}
      >
        <View ref={coachRef("tab-" + routeName)} collapsable={false} style={{ width: chrome.navPill.width, height: chrome.navPill.height, alignItems: "center", justifyContent: "center" }}>
          {/* Drawn as a shape, not as the view's background: the background lost its rounded corners on some
              devices while the tab changed. */}
          <Reanimated.View pointerEvents="none" style={[layer, on]}>
            <Svg width={chrome.navPill.width} height={chrome.navPill.height} style={{ position: "absolute", left: 0, top: 0 }}>
              <Rect x={0} y={0} width={chrome.navPill.width} height={chrome.navPill.height} rx={chrome.navPill.radius} ry={chrome.navPill.radius} fill={p.soft} />
            </Svg>
            <TabIcon name={icon} active color={p.accentInk} />
          </Reanimated.View>
          <Reanimated.View pointerEvents="none" style={[layer, off]}>
            <TabIcon name={icon} active={false} color={p.inkSoft} />
          </Reanimated.View>
        </View>
        {labels === "never" ? null : (
          <View style={{ height: 16, alignSelf: "stretch" }}>
            <Reanimated.View pointerEvents="none" style={[layer, on]}>
              <Text numberOfLines={1} style={{ color: p.accentInk, fontSize: 12, lineHeight: 16, fontWeight: "600" }}>{title}</Text>
            </Reanimated.View>
            <Reanimated.View pointerEvents="none" style={[layer, offLabel]}>
              <Text numberOfLines={1} style={{ color: p.inkSoft, fontSize: 12, lineHeight: 16, fontWeight: "400" }}>{title}</Text>
            </Reanimated.View>
          </View>
        )}
      </View>
    </GestureDetector>
  );
}
