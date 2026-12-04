// The exchange rates page (js/screens/rates.js plus the automatic update): the switch for automatic rates, the
// search, one row per currency with its rate and a tick that keeps it out of the update, and the reset.
import { useMemo, useState } from "react";
import { FlatList, Linking, Text, TextInput, View } from "react-native";
import { Pressable } from "../ui/pressable.tsx";
import { Stack } from "expo-router";
import { fetcher } from "../platform/network.ts";
import { RATE_PROVIDERS } from "../services/rates/providers.ts";
import type { RateUpdateState } from "../services/rates/refresh.ts";
import { appStore, useCommand, useLedger, usePalette, useT } from "../ui/app-context.tsx";
import { currencyName, searchCurrencies } from "../ui/currency-names.ts";
import { confirmDialog, toast } from "../ui/dialogs.tsx";
import { Icon } from "../ui/kit.tsx";
import { openNumberSheet } from "../ui/number-sheet.tsx";
import { SwitchRow } from "../ui/rows.tsx";

// A rate is shown to three decimals (the long tails of the converted numbers are noise): 87.4512 → 87.451, 9 → 9.
// A small rate keeps three significant digits instead, so 0.0054 does not turn into 0.005 or 0.
function rateText(rate: number | undefined): string {
  if (rate === undefined || !Number.isFinite(rate)) return "";
  const shown = rate >= 1 ? Math.round(rate * 1000) / 1000 : Number(rate.toPrecision(3));
  return /e/i.test(String(shown)) ? shown.toFixed(10).replace(/0+$/, "") : String(shown);
}

export function RatesScreen() {
  const data = useLedger();
  const p = usePalette();
  const t = useT();
  const run = useCommand();
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const fixed = data.settings.fixedRates ?? [];
  const state = data.settings.rateUpdate as RateUpdateState | undefined;
  const codes = useMemo(() => {
    const found = searchCurrencies(query, t.locale).filter((c) => c in data.rates);
    if (query.trim()) return found;
    const used = new Set([data.settings.currency, ...data.accounts.map((a) => a.currency), ...data.categories.map((c) => c.currency)]);
    return [...found.filter((c) => used.has(c)), ...found.filter((c) => !used.has(c))];
  }, [query, t.locale, data.rates, data.settings.currency, data.accounts, data.categories]);
  // Edited (locked) currencies come first, under their own heading with the reset; a search shows one plain list.
  const rows = useMemo(() => {
    const locked = query.trim() ? [] : codes.filter((c) => fixed.includes(c) && c !== "KGS");
    const rest = codes.filter((c) => !locked.includes(c));
    const list: ({ head: string; reset?: boolean } | { code: string })[] = [];
    if (locked.length) list.push({ head: "Edited currencies", reset: true }, ...locked.map((code) => ({ code })), { head: "All currencies" });
    return [...list, ...rest.map((code) => ({ code }))];
  }, [codes, fixed, query]);
  const usedProviders = new Set(Object.values(state?.sources ?? {}).map((s) => s.provider));

  const update = async () => {
    setBusy(true);
    const result = await appStore().updateRates(fetcher, true);
    setBusy(false);
    toast(result?.ok ? "Rates updated" : "The rates could not be updated: no source answered");
  };
  const reset = () =>
    confirmDialog(
      "Reset edited rates?",
      () => {
        run((tx) => (tx.setSettings({ fixedRates: [] }), true));
        void update();
      },
      false,
      "Reset",
      "Edited rates will be replaced with the automatic ones. This needs the internet.",
    );
  const setFixed = (code: string, on: boolean) => run((tx) => (tx.setSettings({ fixedRates: on ? [...fixed.filter((c) => c !== code), code] : fixed.filter((c) => c !== code) }), true));
  const edit = (code: string) =>
    openNumberSheet(
      "Exchange rate",
      rateText(data.rates[code]),
      (text) => {
        const n = Number(text);
        if (!Number.isFinite(n) || n <= 0) {
          toast("Use a positive number");
          return false;
        }
        if (code === "KGS" && n !== 1) {
          toast("KGS is the base currency (1)");
          return false;
        }
        run((tx) => {
          tx.setRates({ ...tx.data.rates, [code]: n });
          if (code !== "KGS" && !fixed.includes(code)) tx.setSettings({ fixedRates: [...fixed, code] });
          return true;
        });
      },
      { decimal: true },
    );
  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <Stack.Screen options={{ title: t.t("Exchange rates") }} />
      <FlatList
        data={rows}
        keyExtractor={(row) => ("code" in row ? row.code : row.head)}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: 32 }}
        initialNumToRender={12}
        maxToRenderPerBatch={16}
        windowSize={9}
        ListHeaderComponent={
          <>
        <SwitchRow label="Automatic rates" value={!!data.settings.autoRates} onChange={(autoRates) => run((tx) => (tx.setSettings({ autoRates }), true))} />
        {/* One quiet line: when the rates were last asked for, and a small button to ask now. */}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 18, paddingTop: 2, paddingBottom: 10 }}>
          <Text style={{ flex: 1, color: p.muted, fontSize: 13, lineHeight: 18 }}>{state ? `${t.t("Last attempt")}: ${state.at.slice(0, 16).replace("T", " ")} UTC · ${state.ok ? t.t("updated") : t.t("no source answered")}` : ""}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={t.t("Update now")} disabled={busy} onPress={() => void update()} style={{ flexDirection: "row", alignItems: "center", gap: 6, height: 36, paddingHorizontal: 14, borderRadius: 18, backgroundColor: p.soft, opacity: busy ? 0.6 : 1 }}>
            <Icon name="repeat" size={17} color={p.accentInk} />
            <Text style={{ color: p.accentInk, fontSize: 14, fontWeight: "600" }}>{t.t(busy ? "Updating…" : "Update now")}</Text>
          </Pressable>
        </View>
        {RATE_PROVIDERS.filter((x) => x.attribution && usedProviders.has(x.id)).map((x) => (
          <Text key={x.id} style={{ color: p.accentInk, fontSize: 12, paddingHorizontal: 18, paddingBottom: 6 }} onPress={() => void Linking.openURL(x.attribution!.url)}>
            {x.attribution!.text}
          </Text>
        ))}
        <View style={{ paddingHorizontal: 18, paddingBottom: 8 }}>
          <TextInput value={query} onChangeText={setQuery} placeholder={t.t("Code, name or country")} placeholderTextColor={p.muted} autoCorrect={false} style={{ borderWidth: 1, borderColor: p.line, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 11, color: p.ink, fontSize: 16 }} />
          <Text style={{ color: p.muted, fontSize: 12, lineHeight: 16, marginTop: 8 }}>{t.t("A locked currency keeps its rate in the automatic update. An edited rate gets locked automatically.")}</Text>
        </View>
          </>
        }
        renderItem={({ item: row }) => {
          if ("head" in row)
            return (
              <View style={{ flexDirection: "row", alignItems: "center", paddingLeft: 18, paddingRight: 10, paddingTop: 14, paddingBottom: 4 }}>
                <Text style={{ flex: 1, color: p.muted, fontSize: 13, fontWeight: "600" }}>{t.t(row.head)}</Text>
                {row.reset ? (
                  <Pressable accessibilityRole="button" onPress={reset} style={{ paddingHorizontal: 12, paddingVertical: 8 }}>
                    <Text style={{ color: p.accentInk, fontSize: 14, fontWeight: "600" }}>{t.t("Reset")}</Text>
                  </Pressable>
                ) : null}
              </View>
            );
          const { code } = row;
          const kept = fixed.includes(code);
          return (
            <View key={code} style={{ flexDirection: "row", alignItems: "center", minHeight: 64 }}>
              <Pressable accessibilityRole="button" accessibilityLabel={`${currencyName(code, t.locale)} ${code}`} onPress={() => edit(code)} style={{ flex: 1, paddingVertical: 10, paddingHorizontal: 18 }}>
                <Text style={{ color: p.ink, fontSize: 16 }}>{currencyName(code, t.locale)}</Text>
                <Text style={{ color: p.muted, fontSize: 13, marginTop: 2 }}>{`1 ${code} = ${rateText(data.rates[code])} KGS`}</Text>
              </Pressable>
              {code === "KGS" ? null : (
                <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: kept }} accessibilityLabel={`${t.t("Do not update automatically")}: ${code}`} onPress={() => setFixed(code, !kept)} style={{ width: 56, height: 56, alignItems: "center", justifyContent: "center" }}>
                  <Icon name="lock" size={22} filled={kept} color={kept ? p.accent : p.muted} />
                </Pressable>
              )}
            </View>
          );
        }}
        ListFooterComponent={
          <>
        {codes.length ? null : <Text style={{ color: p.muted, textAlign: "center", padding: 24 }}>{t.t("No currencies found")}</Text>}
          </>
        }
      />
    </View>
  );
}
