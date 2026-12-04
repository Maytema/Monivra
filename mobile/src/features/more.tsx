// More: budgets, scheduled payments, exchange rates, data, settings; and those pages.
import { Fragment, useCallback, useState } from "react";
import { Text, View } from "react-native";
import { Pressable } from "../ui/pressable.tsx";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import { APP_VERSION } from "../application/store.ts";
import { SyncLine } from "./sync-bar.tsx";
import { usePalette, useT } from "../ui/app-context.tsx";
import { openSharedAccess } from "./shared-access.tsx";
import { HintBanner } from "../ui/hint-banner.tsx";
import { Icon, Screen } from "../ui/kit.tsx";
import { BrandMark } from "../ui/brand-mark.tsx";

// The sync line under the header: red without an account, green with the time of the last copy once signed in.
// Tapping it opens the profile page, the same one for both states.
// The groups of the menu (js/screens/more/menu.js). Pages that are not built yet are not listed.
const GROUPS = [
  ["Account", [
    ["Subscription", "award", "subscription"],
    ["Profile", "userCircle", "profile"],
  ]],
  ["Budgets and payments", [
    ["Scheduled payments", "calendar", "/scheduled"],
    ["Budgets", "budget", "/budgets"],
  ]],
  ["Settings and data", [
    ["Settings", "gear", "/settings"],
    ["Data", "database", "/data"],
  ]],
  ["Information", [
    ["Instructions", "play", "instructions"],
    ["Support", "help", "support"],
    ["About our team", "team", "about"],
    ["Privacy policy", "shieldSearch", "privacyPolicy"],
    ["Terms of use", "checklist", "terms"],
  ]],
] as const;

export function MoreScreen() {
  const t = useT();
  const p = usePalette();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, paddingTop: insets.top, backgroundColor: p.bg }}>
      <Screen padded={false} bar={false}>
        {/* One child: Screen puts a gap between its children, which pushed the status line and every group apart. */}
        <View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, height: 59, paddingHorizontal: 18, borderBottomWidth: 1, borderBottomColor: p.line }}>
          <BrandMark height={38} onDark={p.dark} />
          <Text numberOfLines={1} style={{ flexShrink: 1, color: p.ink, fontSize: 29, fontWeight: "600" }}>
            Monivra
          </Text>
          <View style={{ backgroundColor: "#000000", borderRadius: 9, paddingTop: 3, paddingBottom: 4, paddingHorizontal: 10 }}>
            <Text style={{ color: "#ffffff", fontSize: 18, fontWeight: "500" }}>{t.t("Premium")}</Text>
          </View>
        </View>
        <SyncLine />
        {GROUPS.map(([title, group], i) => (
          <Fragment key={i}>
          <View style={{ paddingBottom: 6, borderBottomWidth: i === GROUPS.length - 1 ? 0 : 1, borderBottomColor: p.line }}>
            <Text style={{ color: p.muted, fontSize: 13, fontWeight: "600", paddingHorizontal: 18, paddingTop: 14, paddingBottom: 4 }}>{t.t(title)}</Text>
            {group.map(([label, icon, href]) => (
              <Pressable key={href} accessibilityRole="button" onPress={() => (href.startsWith("/") ? router.push(href as "/settings") : router.push({ pathname: "/info", params: { kind: href } }))} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 18, height: 52, paddingHorizontal: 18, backgroundColor: pressed ? p.sheet : "transparent" })}>
                <Icon name={icon} size={24} color={p.ink} />
                <Text style={{ color: p.ink, fontSize: 17 }}>{t.t(label)}</Text>
              </Pressable>
            ))}
          </View>
            {i === 0 ? <HintBanner plain id="shared-access" text="Shared access" onPress={openSharedAccess} /> : null}
          </Fragment>
        ))}
        <Text style={{ color: p.muted, fontSize: 14, textAlign: "center", paddingTop: 22, paddingBottom: 24 }}>{`Monivra · ${APP_VERSION}`}</Text>
        </View>
      </Screen>
    </View>
  );
}
