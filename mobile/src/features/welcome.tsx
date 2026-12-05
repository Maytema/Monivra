// First start: two short screens. The first says hello and that going on means accepting the privacy policy and the
// terms (no check box: it is the same act, and one tap less). The second offers the main currency and the number format,
// already guessed from the phone's region (no permission is needed for that), and lets the person change them before
// starting. "Start" begins with a basic set of accounts and categories that the person changes as they like.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Easing, Text, View } from "react-native";
import { getLocales } from "expo-localization";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CURRENCIES } from "../domain/currencies.ts";
import { formatNumber, NUMBER_FORMATS } from "../domain/money.ts";
import { currencyName } from "../ui/currency-names.ts";
import { openLegal } from "./info.tsx";
import { openCurrencySheet } from "../ui/currency-sheet.tsx";
import { appStore, usePalette, useT } from "../ui/app-context.tsx";
import { Pressable } from "../ui/pressable.tsx";
import { BrandMark } from "../ui/brand-mark.tsx";
import { Button, Icon } from "../ui/kit.tsx";
import { PremiumPage } from "./premium.tsx";

// The format that matches the phone's separators (a space or a no-break space groups the same way).
export function guessFormat(group: string | null | undefined, decimal: string | null | undefined): string {
  const g = group && /\s/.test(group) ? " " : group;
  const key = `${g}|${decimal}`;
  return ({ ",|.": "comma-dot", ".|,": "dot-comma", " |.": "space-dot", " |,": "space-comma" } as Record<string, string>)[key] ?? "comma-dot";
}

export function guessCurrency(code: string | null | undefined, fallback: string): string {
  return code && CURRENCIES.some((c) => c.code === code) ? code : fallback;
}

function Fade({ id, children }: { id: string; children: ReactNode }) {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    a.setValue(0);
    Animated.timing(a, { toValue: 1, duration: 280, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [id, a]);
  return <Animated.View style={{ flex: 1, opacity: a, transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }] }}>{children}</Animated.View>;
}

export function Welcome() {
  const p = usePalette();
  const t = useT();
  const locale = getLocales()[0];
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState<"hello" | "money" | "premium">("hello");
  const [formats, setFormats] = useState(false);
  const [currency, setCurrency] = useState(() => guessCurrency(locale?.currencyCode, "USD"));
  const [format, setFormat] = useState(() => guessFormat(locale?.digitGroupingSeparator, locale?.decimalSeparator));
  const link = { color: p.accentInk, textDecorationLine: "underline" } as const;
  const begin = () => appStore().begin("starter", t.t, { currency, numberFormat: format });
  // The Premium offer is the last step, before the application: nothing of it is seen behind.
  if (step === "premium")
    return (
      <View style={{ flex: 1, backgroundColor: p.bg, paddingTop: insets.top, paddingBottom: insets.bottom }}>
        <PremiumPage onClose={begin} />
      </View>
    );
  return (
    <View style={{ flex: 1, backgroundColor: p.bg, paddingHorizontal: 24, paddingTop: insets.top, paddingBottom: 28 + insets.bottom }}>
      <Fade id={step}>
        {step === "hello" ? (
          <>
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 18 }}>
              <BrandMark height={92} />
              <Text style={{ color: p.ink, fontSize: 30, fontWeight: "600", textAlign: "center" }}>{t.t("Welcome to {app}", { app: "Monivra" })}</Text>
              <Text style={{ color: p.muted, fontSize: 16, textAlign: "center" }}>{t.t("Understand your money at a glance")}</Text>
            </View>
            <Text style={{ color: p.muted, fontSize: 13.5, lineHeight: 20, textAlign: "center", marginBottom: 16 }}>
              {t.t("By continuing, you accept our")}{" "}
              <Text style={link} onPress={() => openLegal("privacyPolicy")}>{t.t("Privacy policy")}</Text>
              {" "}{t.t("and")}{" "}
              <Text style={link} onPress={() => openLegal("terms")}>{t.t("Terms of use")}</Text>
            </Text>
            <Button label="Continue" onPress={() => setStep("money")} />
          </>
        ) : (
          <>
            <View style={{ flex: 1, justifyContent: "center" }}>
              <Text style={{ color: p.ink, fontSize: 26, fontWeight: "600", textAlign: "center" }}>{t.t("Settings")}</Text>
              <Text style={{ color: p.muted, fontSize: 14.5, textAlign: "center", marginTop: 6, marginBottom: 24 }}>{t.t("We picked this from your phone. You can change it now or later in Settings.")}</Text>
              <Text style={{ color: p.muted, fontSize: 13, marginBottom: 6, marginLeft: 4 }}>{t.t("Main currency")}</Text>
              <Pressable accessibilityRole="button" onPress={() => openCurrencySheet(currency, setCurrency)} style={{ height: 60, borderRadius: 14, borderWidth: 1.5, borderColor: p.line, flexDirection: "row", alignItems: "center", paddingHorizontal: 16, gap: 10 }}>
                <Text style={{ color: p.ink, fontSize: 17, fontWeight: "600" }}>{currency}</Text>
                <Text numberOfLines={1} style={{ flex: 1, color: p.muted, fontSize: 15 }}>{currencyName(currency, t.locale)}</Text>
                <Icon name="right" size={18} color={p.muted} />
              </Pressable>
              <Text style={{ color: p.muted, fontSize: 13, marginTop: 22, marginBottom: 6, marginLeft: 4 }}>{t.t("Currency format")}</Text>
              <View style={{ borderRadius: 14, borderWidth: 1.5, borderColor: p.line, overflow: "hidden" }}>
                <Pressable accessibilityRole="button" accessibilityState={{ expanded: formats }} onPress={() => setFormats(!formats)} style={{ flexDirection: "row", alignItems: "center", height: 60, paddingHorizontal: 16 }}>
                  <Text style={{ flex: 1, color: p.ink, fontSize: 16 }}>{`${formatNumber(123456789, format, true, 2)} ${currency}`}</Text>
                  <Icon name={formats ? "up" : "down"} size={18} color={p.muted} />
                </Pressable>
                {formats
                  ? NUMBER_FORMATS.filter((id) => id !== format).map((id) => (
                      <Pressable key={id} accessibilityRole="radio" accessibilityState={{ selected: false }} onPress={() => (setFormat(id), setFormats(false))} style={{ flexDirection: "row", alignItems: "center", height: 52, paddingHorizontal: 16, borderTopWidth: 1, borderTopColor: p.line }}>
                        <Text style={{ flex: 1, color: p.ink, fontSize: 16 }}>{`${formatNumber(123456789, id, true, 2)} ${currency}`}</Text>
                      </Pressable>
                    ))
                  : null}
              </View>
            </View>
            <Button label="Start" onPress={() => setStep("premium")} />
          </>
        )}
      </Fade>
    </View>
  );
}
