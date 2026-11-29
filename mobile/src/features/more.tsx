// More: budgets, scheduled payments, exchange rates, data, settings; and those pages.
import { Fragment } from "react";
import { Text, View } from "react-native";
import { Pressable } from "../ui/pressable.tsx";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import { APP_VERSION } from "../application/store.ts";
import { usePalette, useT } from "../ui/app-context.tsx";
import { openSharedAccess } from "./shared-access.tsx";
import { HintBanner } from "../ui/hint-banner.tsx";
import { Icon, Screen } from "../ui/kit.tsx";
import { BrandMark } from "../ui/brand-mark.tsx";
import { LAB_BUILD } from "../platform/lab.ts";

// The groups of the menu (js/screens/more/menu.js). Pages that are not built yet are not listed.
const GROUPS = [
  [
    ["Subscription", "award", "subscription"],
    ["Profile", "userCircle", "profile"],
  ],
  [
    ["Scheduled payments", "calendar", "/scheduled"],
    ["Budgets", "budget", "/budgets"],
  ],
  [
    ["Settings", "gear", "/settings"],
    ["Data", "database", "/data"],
  ],
  [
    ["Instructions", "play", "instructions"],
    ["Support", "help", "support"],
    ["About our team", "team", "about"],
    ["Privacy policy", "shieldSearch", "privacyPolicy"],
    ["Terms of use", "checklist", "terms"],
  ],
] as const;
// The speed-check lab application has one more page (features/lab-screen.tsx).
const LAB_GROUP = [["Lab: speed check", "gear", "/lab"]] as const;

export function MoreScreen() {
  const t = useT();
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const groups: readonly (readonly (readonly [string, string, string])[])[] = LAB_BUILD ? [...GROUPS, LAB_GROUP] : GROUPS;
  return (
    <View style={{ flex: 1, paddingTop: insets.top, backgroundColor: p.bg }}>
      <Screen padded={false} bar={false}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, height: 59, paddingHorizontal: 18, borderBottomWidth: 1, borderBottomColor: p.line }}>
          <BrandMark height={38} onDark={p.dark} />
          <Text numberOfLines={1} style={{ flexShrink: 1, color: p.ink, fontSize: 29, fontWeight: "600" }}>
            Monivra
          </Text>
          <View style={{ backgroundColor: "#000000", borderRadius: 9, paddingTop: 3, paddingBottom: 4, paddingHorizontal: 10 }}>
            <Text style={{ color: "#ffffff", fontSize: 18, fontWeight: "500" }}>{t.t("Premium")}</Text>
          </View>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 15, height: 41, paddingHorizontal: 18, borderBottomWidth: 1, borderBottomColor: p.line }}>
          <Icon name="cloud" size={23} color={p.positive} />
          <Text style={{ color: p.muted, fontSize: 14 }}>{t.t("Local data · Closed Beta")}</Text>
        </View>
        {groups.map((group, i) => (
          <Fragment key={i}>
          <View style={{ paddingVertical: 9, borderBottomWidth: i === groups.length - 1 ? 0 : 1, borderBottomColor: p.line }}>
            {group.map(([label, icon, href]) => (
              <Pressable key={href} accessibilityRole="button" onPress={() => (href.startsWith("/") ? router.push(href as "/settings") : router.push({ pathname: "/info", params: { kind: href } }))} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 18, height: 56, paddingHorizontal: 18, backgroundColor: pressed ? p.sheet : "transparent" })}>
                <Icon name={icon} size={24} color={p.ink} />
                <Text style={{ color: p.ink, fontSize: 17 }}>{t.t(label)}</Text>
              </Pressable>
            ))}
          </View>
            {i === 0 ? <HintBanner plain id="shared-access" text="Shared access" onPress={openSharedAccess} /> : null}
          </Fragment>
        ))}
        <Text style={{ color: p.muted, fontSize: 14, textAlign: "center", paddingTop: 22, paddingBottom: 24 }}>{`Monivra · ${APP_VERSION}`}</Text>
      </Screen>
    </View>
  );
}
