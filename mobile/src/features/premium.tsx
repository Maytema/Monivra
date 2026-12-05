// The Premium offer (the owner, 2026-12-06): a full page opened once after the first start and from the Premium plate of the
// More tab. A close cross at the right (reached by the thumb), a centred headline, three benefit cards, three plans with the
// yearly one chosen and in green (money, a good deal), the button in the theme colour. Buying is not connected yet: the button
// says so in a short dialog. The prices below are SAMPLES until Google Play gives the real ones.
import { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { BrandMark } from "../ui/brand-mark.tsx";
import { usePalette, useT } from "../ui/app-context.tsx";
import { showInfo } from "../ui/dialogs.tsx";
import { Button } from "../ui/kit.tsx";
import { Pressable } from "../ui/pressable.tsx";
import { sheets, useCloseLayer } from "../ui/sheets.tsx";
import { openLegal } from "./info.tsx";

// Sample prices (the owner decides the real ones). Everything shown (per week, per month, the saving) is worked out from them.
export const PRICES = { symbol: "$", month: 2.99, year: 14.99, forever: 34.99 } as const;
const money = (value: number): string => `${PRICES.symbol}${value.toFixed(2)}`;
// What a year costs when paid by the month, against the yearly price.
export const yearSaving = (): number => Math.round((1 - PRICES.year / (PRICES.month * 12)) * 100);

type Plan = "month" | "year" | "forever";

const ICON_PATHS: Record<"unlimited" | "sync" | "backup", readonly string[]> = {
  unlimited: ["M12 12c-1.6-2.2-3.2-3.5-5-3.5a3.5 3.5 0 0 0 0 7c1.8 0 3.4-1.3 5-3.5zm0 0c1.6 2.2 3.2 3.5 5 3.5a3.5 3.5 0 0 0 0-7c-1.8 0-3.4 1.3-5 3.5z"],
  sync: ["M20 11a8 8 0 0 0-14.3-4.5L4 8.5", "M4 4v4.5h4.5", "M4 13a8 8 0 0 0 14.3 4.5l1.7-2", "M20 20v-4.5h-4.5"],
  backup: ["M7.5 18.5a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18.4 9.8a4.3 4.3 0 0 1-.9 8.7z", "M12 16v-5", "M9.8 12.8L12 10.6l2.2 2.2"],
};

function Glyph({ name, color }: { name: keyof typeof ICON_PATHS; color: string }) {
  return (
    <Svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      {ICON_PATHS[name].map((d) => (
        <Path key={d} d={d} />
      ))}
    </Svg>
  );
}

function Benefit({ icon, title, text }: { icon: keyof typeof ICON_PATHS; title: string; text: string }) {
  const p = usePalette();
  const t = useT();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 14, backgroundColor: p.sheet, borderWidth: 1, borderColor: p.line, borderRadius: 18, paddingVertical: 11, paddingHorizontal: 14 }}>
      <View style={{ width: 46, height: 46, borderRadius: 14, backgroundColor: p.soft, alignItems: "center", justifyContent: "center" }}>
        <Glyph name={icon} color={p.accentInk} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: p.ink, fontSize: 16.5, fontWeight: "600" }}>{t.t(title)}</Text>
        <Text style={{ color: p.muted, fontSize: 13.5, lineHeight: 19 }}>{t.t(text)}</Text>
      </View>
    </View>
  );
}

function PlanRow({ chosen, onPress, name, line, price, tail, badge, saving, mid }: { chosen: boolean; onPress: () => void; name: string; line: string; price: string; tail?: string; badge?: string; saving?: string; mid?: boolean }) {
  const p = usePalette();
  const t = useT();
  const onGreen = p.dark ? "#06261c" : "#ffffff";
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected: chosen }}
      onPress={onPress}
      style={{ flexDirection: "row", alignItems: "center", gap: 14, borderRadius: 18, borderWidth: chosen ? 2.5 : 1.5, borderColor: chosen ? p.positive : p.line, backgroundColor: chosen ? `${p.positive}22` : p.sheet, paddingVertical: mid ? 15 : 11, paddingHorizontal: 16 }}
    >
      <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: chosen ? 7 : 2, borderColor: chosen ? p.positive : p.muted, backgroundColor: p.bg }} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: p.ink, fontSize: 17, fontWeight: "600" }}>{t.t(name)}</Text>
        <Text style={{ color: p.muted, fontSize: 13, lineHeight: 18 }}>{line}</Text>
      </View>
      <View style={{ alignItems: "flex-end", gap: 3 }}>
        <Text style={{ color: p.ink, fontSize: 19, fontWeight: "700" }}>{price}</Text>
        {saving ? (
          <View style={{ backgroundColor: p.dark ? p.positive : p.positiveInk, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 }}>
            <Text style={{ color: onGreen, fontSize: 13, fontWeight: "700" }}>{saving}</Text>
          </View>
        ) : tail ? (
          <Text style={{ color: p.muted, fontSize: 12.5 }}>{tail}</Text>
        ) : null}
      </View>
      {badge ? (
        <View style={{ position: "absolute", top: -11, right: 16, backgroundColor: p.dark ? p.positive : p.positiveInk, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 3 }}>
          <Text style={{ color: onGreen, fontSize: 11.5, fontWeight: "700" }}>{t.t(badge)}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

function Premium() {
  const p = usePalette();
  const t = useT();
  const close = useCloseLayer();
  const [plan, setPlan] = useState<Plan>("year");
  const unavailable = () => showInfo("Purchases will open soon. Your data stays on this phone.", "Not available yet");
  const label = plan === "year" ? "Try free for 5 days" : plan === "month" ? "Subscribe" : "Buy forever";
  const note =
    plan === "year" ? t.t("5 days free, then {price} a year. Cancel any time.", { price: money(PRICES.year) }) : plan === "month" ? t.t("{price} a month. Cancel any time.", { price: money(PRICES.month) }) : t.t("One payment, yours for good.");
  const link = { color: p.muted, fontSize: 12.5 } as const;
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 22, paddingBottom: 18 }} showsVerticalScrollIndicator={false}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, height: 56 }}>
        <BrandMark height={36} onDark={p.dark} />
        <Text style={{ color: p.ink, fontSize: 26, fontWeight: "600" }}>Monivra</Text>
        <View style={{ backgroundColor: "#000000", borderRadius: 8, paddingTop: 3, paddingBottom: 4, paddingHorizontal: 9 }}>
          <Text style={{ color: "#ffffff", fontSize: 16, fontWeight: "500" }}>{t.t("Premium")}</Text>
        </View>
        <View style={{ flex: 1 }} />
        <Pressable accessibilityRole="button" accessibilityLabel={t.t("Close")} onPress={close} hitSlop={6} style={{ width: 48, height: 48, marginRight: -14, alignItems: "center", justifyContent: "center" }}>
          <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={p.ink} strokeWidth={2} strokeLinecap="round">
            <Path d="M5 5l14 14M19 5L5 19" />
          </Svg>
        </Pressable>
      </View>
      <Text accessibilityRole="header" style={{ color: p.ink, fontSize: 32, fontWeight: "700", textAlign: "center", marginTop: 18 }}>{t.t("Money under control")}</Text>
      <Text style={{ color: p.muted, fontSize: 16, textAlign: "center", marginTop: 6 }}>{t.t("Unlimited, in sync, backed up.")}</Text>
      <View style={{ gap: 10, marginTop: 22 }}>
        <Benefit icon="unlimited" title="Unlimited" text="Accounts, categories, budgets and scheduled payments." />
        <Benefit icon="sync" title="Auto-sync" text="Everything syncs automatically with your other devices." />
        <Benefit icon="backup" title="Cloud backup" text="A fresh copy every day. A new phone starts where the old one stopped." />
      </View>
      <View style={{ flex: 1, minHeight: 22 }} />
      <View accessibilityRole="radiogroup" style={{ gap: 10, marginTop: 8 }}>
        <PlanRow chosen={plan === "month"} onPress={() => setPlan("month")} name="Month" line={t.t("{amount} a week", { amount: money((PRICES.month * 12) / 52) })} price={money(PRICES.month)} tail={t.t("per month")} />
        <PlanRow
          mid
          chosen={plan === "year"}
          onPress={() => setPlan("year")}
          name="Year"
          line={`${t.t("{amount} a month", { amount: money(PRICES.year / 12) })} · ${t.t("{amount} a week", { amount: money(PRICES.year / 52) })}`}
          price={money(PRICES.year)}
          badge="Best offer"
          saving={t.t("Save {n}%", { n: yearSaving() })}
        />
        <PlanRow chosen={plan === "forever"} onPress={() => setPlan("forever")} name="Forever" line={t.t("Pay once, keep for good")} price={money(PRICES.forever)} tail={t.t("one payment")} />
      </View>
      <View style={{ marginTop: 18 }}>
        <Button label={label} onPress={unavailable} />
      </View>
      <Text style={{ color: p.muted, fontSize: 13.5, textAlign: "center", marginTop: 10 }}>{note}</Text>
      <View style={{ flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 8, marginTop: 6 }}>
        <Text style={link} onPress={unavailable}>{t.t("Restore purchase")}</Text>
        <Text style={link}>·</Text>
        <Text style={link} onPress={() => openLegal("privacyPolicy")}>{t.t("Privacy")}</Text>
        <Text style={link}>·</Text>
        <Text style={link} onPress={() => openLegal("terms")}>{t.t("Terms")}</Text>
      </View>
    </ScrollView>
  );
}

export const openPremium = (): number => sheets.open(<Premium />, "full", { swipeDown: true });
