// The bottom navigation bar of the first application (css/navbar.css): a tinted bar, an icon in a
// pill that is filled for the open tab, a label under it. It is drawn edge to edge, so its bottom
// padding is the larger of the design's minimum and the system's inset (gesture bar or three buttons).
import { startTransition, useEffect, useRef, useState } from "react";
import { lab } from "../platform/lab-flags.ts";
import { LAB_BUILD, registerTab } from "../platform/lab.ts";
import { StyleSheet, Text, View } from "react-native";
import { Pressable } from "./pressable.tsx";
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
  // The pill moves to the pressed tab at once, in a frame of its own; the screen is built after that frame. Before, the
  // pill moved only together with the new screen, so for the moment the screen took the press looked lost and was
  // pressed again.
  const [pressed, setPressed] = useState<string | null>(null);
  // The press that is current: a navigation waiting for its frame is dropped when a newer press came meanwhile, and the
  // route key is read from the latest state at that frame (a key captured when the bar was drawn can be stale).
  const pressSeq = useRef(0);
  useEffect(() => {
    const name = state.routes[state.index]?.name;
    // Take `asked` from the navigator only when no newer target is pending (nothing asked, or the asked tab was reached);
    // a slow navigation to B that commits after the person already asked for A must not overwrite A.
    if (asked.current === undefined || asked.current === name) asked.current = name;
    // The pill is released only when the navigator reached the pressed tab.
    setPressed((cur) => (cur === null || cur === name ? null : cur));
  }, [state.index, state.routes]);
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
        const active = pressed ? pressed === route.name : state.index === index;
        const color = active ? p.accentInk : p.inkSoft;
        const press = () => {
          if (asked.current === route.name && shown.current.routes[shown.current.index]?.name === route.name) return void console.log(`[perf] tab press dropped ${route.name}`);
          console.log(`[perf] tab press ${route.name}`);
          // The picture of the screen being left stops now, before the new tab is built.
          stopPictures();
          const event = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
          if (event.defaultPrevented) return;
          asked.current = route.name;
          setPressed(route.name);
          const seq = ++pressSeq.current;
          const go = () => {
            if (seq !== pressSeq.current) return;
            navigateToTab(shown.current.routes.find((r) => r.name === route.name)?.key ?? route.key);
          };
          if (lab.transition) startTransition(go);
          else requestAnimationFrame(go);
        };
        if (LAB_BUILD) registerTab(route.name, press);
        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={t.t(tab.title)}
            onPressIn={press}
            style={{ flex: 1, minWidth: 0, minHeight: chrome.navItem, alignItems: "center", justifyContent: "center", gap: 4 }}
          >
            <View
              ref={coachRef("tab-" + tab.name)}
              collapsable={false}
              style={{
                width: chrome.navPill.width,
                height: chrome.navPill.height,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {/* Drawn as a shape, not as the view's background: the background lost its rounded corners on some
                  devices while the tab changed. */}
              {active ? (
                <Svg width={chrome.navPill.width} height={chrome.navPill.height} style={{ position: "absolute", left: 0, top: 0 }}>
                  <Rect x={0} y={0} width={chrome.navPill.width} height={chrome.navPill.height} rx={chrome.navPill.radius} ry={chrome.navPill.radius} fill={p.soft} />
                </Svg>
              ) : null}
              <TabIcon name={tab.icon} active={active} color={color} />
            </View>
            {labels === "never" ? null : (
              <Text numberOfLines={1} style={{ color, fontSize: 12, lineHeight: 16, fontWeight: active ? "600" : "400", opacity: labels === "active" && !active ? 0 : 1 }}>
                {t.t(tab.title)}
              </Text>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}
