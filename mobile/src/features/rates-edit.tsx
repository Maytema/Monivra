// The list of exchange rates to edit (the first application's "Edit exchange rates"): a search, the order (by name or
// by code), and blocks: edited (with a lock before the rate), the main currency, the currencies in use, the others.
// One flat list of rows of a fixed height, like the currency picker, so any part of it is drawn at once.
import { memo, useMemo, useState } from "react";
import { FlatList, Text, TextInput, View } from "react-native";
import { Stack } from "expo-router";
import { Pressable } from "../ui/pressable.tsx";
import { appStore, useCommand, useLedger, usePalette, useT } from "../ui/app-context.tsx";
import { PrimaryPill, TextButton } from "../ui/calendar-sheet.tsx";
import { byText, currencyName, searchCurrencies, sortKey } from "../ui/currency-names.ts";
import { DialogActions, DialogTitle, toast } from "../ui/dialogs.tsx";
import { Icon } from "../ui/kit.tsx";
import { cleanDecimal, rateText } from "../ui/number-text.ts";
import { sheets, useCloseLayer } from "../ui/sheets.tsx";
import { fetcher } from "../platform/network.ts";

type Row = { kind: "head"; title: string } | { kind: "code"; code: string };
const HEAD_HEIGHT = 40;
const ROW_HEIGHT = 52;
const rowHeight = (r: Row | undefined): number => (r?.kind === "head" ? HEAD_HEIGHT : ROW_HEIGHT);
const SORTS = [
  ["name", "By name"],
  ["code", "By code"],
] as const;

export function RatesEditScreen() {
  const data = useLedger();
  const p = usePalette();
  const t = useT();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"name" | "code">(data.settings.currencySort === "code" ? "code" : "name");
  const fixed = data.settings.fixedRates ?? [];
  const main = data.settings.currency;
  const rows = useMemo((): Row[] => {
    const known = searchCurrencies(query, t.locale).filter((c) => c in data.rates);
    const key = (code: string) => (sort === "code" ? code.toLowerCase() : sortKey(code, t.locale));
    const ordered = (codes: string[]) => [...codes].sort((a, b) => byText(key(a), key(b)));
    const codeRows = (codes: string[]): Row[] => codes.map((code) => ({ kind: "code", code }));
    if (query.trim()) return codeRows(ordered(known));
    const used = new Set([...data.accounts.map((a) => a.currency), ...data.categories.map((c) => c.currency)]);
    const edited = known.filter((c) => fixed.includes(c) && c !== main);
    const rest = known.filter((c) => !edited.includes(c) && c !== main);
    const blocks: [string, string[]][] = [
      ["Edited currencies", ordered(edited)],
      ["Main currency", known.includes(main) ? [main] : []],
      ["Currencies used", ordered(rest.filter((c) => used.has(c)))],
      ["Other currencies", ordered(rest.filter((c) => !used.has(c)))],
    ];
    return blocks.flatMap(([title, codes]): Row[] => (codes.length ? [{ kind: "head", title }, ...codeRows(codes)] : []));
  }, [query, sort, t.locale, data.rates, data.accounts, data.categories, main, fixed]);
  const offsets = useMemo(() => {
    const out: number[] = [];
    let y = 0;
    for (const r of rows) out.push(y), (y += rowHeight(r));
    return out;
  }, [rows]);
  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <Stack.Screen options={{ title: t.t("Edit rates") }} />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginHorizontal: 17, marginTop: 8, paddingHorizontal: 14, borderWidth: 1, borderColor: p.line, borderRadius: 14 }}>
        <Icon name="search" size={20} color={p.muted} />
        <TextInput value={query} onChangeText={setQuery} placeholder={t.t("Code, name or country")} placeholderTextColor={p.muted} autoCorrect={false} style={{ flex: 1, minHeight: 48, color: p.ink, fontSize: 16, paddingVertical: 0 }} />
      </View>
      <View style={{ flexDirection: "row", gap: 8, paddingTop: 12, paddingBottom: 4, paddingHorizontal: 17 }}>
        {SORTS.map(([id, label]) => (
          <Pressable key={id} accessibilityRole="button" accessibilityState={{ selected: sort === id }} onPress={() => setSort(id)} style={{ flex: 1, minHeight: 40, alignItems: "center", justifyContent: "center", borderRadius: 20, borderWidth: 1, borderColor: sort === id ? p.accent : p.line, backgroundColor: sort === id ? p.accent : "transparent" }}>
            <Text style={{ color: sort === id ? p.onAccent : p.ink, fontSize: 14 }}>{t.t(label)}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={{ color: p.muted, fontSize: 12, textAlign: "center", paddingTop: 6, paddingHorizontal: 18 }}>{t.t("The rate is how many KGS one unit costs")}</Text>
      <FlatList
        data={rows}
        keyExtractor={(r) => (r.kind === "head" ? "h:" + r.title : r.code)}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={16}
        maxToRenderPerBatch={20}
        windowSize={13}
        getItemLayout={(_rows, index) => ({ length: rowHeight(rows[index]), offset: offsets[index] ?? 0, index })}
        contentContainerStyle={{ paddingBottom: 24 }}
        renderItem={({ item }) =>
          item.kind === "head" ? (
            <View style={{ height: HEAD_HEIGHT, justifyContent: "flex-end", paddingBottom: 6, paddingHorizontal: 18 }}>
              <Text numberOfLines={1} style={{ color: p.muted, fontSize: 14, fontWeight: "600" }}>{t.t(item.title)}</Text>
            </View>
          ) : (
            <RateRow code={item.code} rate={data.rates[item.code]} locked={fixed.includes(item.code)} locale={t.locale} />
          )
        }
        ListEmptyComponent={<Text style={{ color: p.muted, textAlign: "center", padding: 24 }}>{t.t("No currencies found")}</Text>}
      />
    </View>
  );
}

const RateRow = memo(function RateRow({ code, rate, locked, locale }: { code: string; rate: number | undefined; locked: boolean; locale: string }) {
  const p = usePalette();
  const name = currencyName(code, locale);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name} ${code}`}
      disabled={code === "KGS"}
      onPress={() => sheets.open(<RateDialog code={code} />, "dialog")}
      style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 10, height: ROW_HEIGHT, paddingHorizontal: 18, backgroundColor: pressed ? p.tint : "transparent" })}
    >
      <Text numberOfLines={1} style={{ flex: 1, color: p.ink, fontSize: 16 }}>{`${name} (${code})`}</Text>
      {locked ? <Icon name="lock" size={15} filled color={p.accent} /> : null}
      <Text style={{ color: p.ink, fontSize: 16 }}>{rateText(rate)}</Text>
    </Pressable>
  );
});

// "1 US Dollar (USD) = [rate] Kyrgyzstani Som (KGS)", with the way back to the automatic rate for an edited one.
function RateDialog({ code }: { code: string }) {
  const data = useLedger();
  const p = usePalette();
  const t = useT();
  const run = useCommand();
  const close = useCloseLayer();
  const fixed = data.settings.fixedRates ?? [];
  const kept = fixed.includes(code);
  const [text, setText] = useState(rateText(data.rates[code]));
  const done = () => {
    const n = Number(text.replace(",", "."));
    if (!Number.isFinite(n) || n <= 0) return toast("Use a positive number");
    run((tx) => {
      tx.setRates({ ...tx.data.rates, [code]: n });
      if (!fixed.includes(code)) tx.setSettings({ fixedRates: [...fixed, code] });
      return true;
    });
    close();
  };
  const automatic = async () => {
    run((tx) => (tx.setSettings({ fixedRates: fixed.filter((c) => c !== code) }), true));
    close();
    const result = await appStore().updateRates(fetcher, true);
    toast(result?.ok ? "Rates updated" : "The rates could not be updated: no source answered");
  };
  return (
    <View>
      <DialogTitle>{t.t("Change the exchange rate")}</DialogTitle>
      <Text style={{ color: p.muted, fontSize: 14, marginTop: 4 }}>{`1 ${currencyName(code, t.locale)} (${code})`}</Text>
      <Text style={{ color: p.muted, fontSize: 18, marginVertical: 6 }}>=</Text>
      <View>
        <Text style={{ color: p.muted, fontSize: 12, marginBottom: 4 }}>{`${currencyName("KGS", t.locale)} (KGS)`}</Text>
        <TextInput value={text} onChangeText={(v) => setText(cleanDecimal(v))} keyboardType="decimal-pad" autoFocus selectTextOnFocus style={{ color: p.ink, fontSize: 16, borderWidth: 1, borderColor: p.accent, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 11 }} />
      </View>
      {kept ? (
        <Pressable accessibilityRole="button" onPress={() => void automatic()} style={{ alignSelf: "flex-start", paddingVertical: 12 }}>
          <Text style={{ color: p.accentInk, fontSize: 14, fontWeight: "600" }}>{t.t("Reset to automatic")}</Text>
        </Pressable>
      ) : null}
      <DialogActions>
        <TextButton label="Cancel" onPress={close} />
        <PrimaryPill label="OK" onPress={done} />
      </DialogActions>
    </View>
  );
}
