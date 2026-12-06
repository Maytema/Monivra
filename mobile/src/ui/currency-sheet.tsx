// The sheet to choose a currency (js/ui/currency-picker.js): a search field (code, sign, name or country), the
// order of the list (by name or by code), and sections: used, major, other. The chosen currency is marked.
import { memo, useMemo, useRef, useState } from "react";
import { FlatList, PanResponder, Text, TextInput, View } from "react-native";
import { Pressable } from "./pressable.tsx";
import { CURRENCIES } from "../domain/currencies.ts";
import { useCommand, useLedger, usePalette, useT } from "./app-context.tsx";
import { byText, currencyName, currencySign, searchCurrencies, sortKey } from "./currency-names.ts";
import { sheets, useCloseLayer } from "./sheets.tsx";
import Svg, { Path } from "react-native-svg";
import { Icon } from "./kit.tsx";
import { rateText } from "./number-text.ts";
import { alpha } from "./theme.ts";

const POPULAR = ["USD", "EUR", "GBP", "CNY", "JPY", "CHF", "CAD", "AUD"];
const SORTS = [
  ["name", "By name"],
  ["code", "By code"],
] as const;

// A page over the whole screen, as in the first application (js/ui/currency-picker.js, "full").
export const openCurrencySheet = (value: string, onPick: (code: string) => void): number => sheets.open(<CurrencySheet value={value} onPick={onPick} />, "full");

function CurrencySheet({ value, onPick }: { value: string; onPick: (code: string) => void }) {
  const p = usePalette();
  const t = useT();
  const close = useCloseLayer();
  const pick = (code: string) => {
    close();
    onPick(code);
  };
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flexDirection: "row", alignItems: "center", paddingVertical: 10, paddingHorizontal: 14 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t.t("Close")} onPress={close} hitSlop={8} style={{ width: 52, height: 44, alignItems: "flex-start", justifyContent: "center", paddingLeft: 4 }}>
          <Icon name="close" size={24} color={p.ink} />
        </Pressable>
        <Text style={{ flex: 1, textAlign: "center", color: p.ink, fontSize: 22 }}>{t.t("Select currency")}</Text>
        <View style={{ width: 52 }} />
      </View>
      <CurrencyList value={value} onPick={pick} />
    </View>
  );
}

// The list itself: the search, the order, the sections, the rows. `rates`: the list of the exchange rates to edit: the rows show
// the rate (and a lock when it was edited), the order is by name or by code, and the sections are edited, used, the others.
export function CurrencyList({ value, onPick, rates = false }: { value?: string; onPick: (code: string) => void; rates?: boolean }) {
  const data = useLedger();
  const p = usePalette();
  const t = useT();
  const run = useCommand();
  const [text, setText] = useState("");
  const saved = data.settings.currencySort === "code" ? "code" : "name";
  const [own, setOwn] = useState<"name" | "code">(saved);
  const by = rates ? own : saved;
  const fixed = data.settings.fixedRates ?? [];
  const sections = useMemo((): [string, string[]][] => {
    if (rates) {
      const key = (code: string) => (by === "code" ? code.toLowerCase() : sortKey(code, t.locale));
      const ordered = (codes: string[]) => [...codes].sort((a, b) => byText(key(a), key(b)));
      const known = searchCurrencies(text, t.locale).filter((c) => c in data.rates);
      if (text.trim()) return [["", known]];
      const used = new Set([data.settings.currency, ...data.accounts.map((a) => a.currency), ...data.categories.map((c) => c.currency)]);
      const edited = known.filter((c) => fixed.includes(c) && c !== "KGS");
      const rest = known.filter((c) => !edited.includes(c));
      return [
        ["Edited currencies", ordered(edited)],
        ["Currencies used", ordered(rest.filter((c) => used.has(c)))],
        ["Other currencies", ordered(rest.filter((c) => !used.has(c)))],
      ];
    }
    if (text.trim()) return [["", searchCurrencies(text, t.locale)]];
    const key = (code: string) => (by === "code" ? code.toLowerCase() : sortKey(code, t.locale));
    const all = CURRENCIES.map((c) => c.code).sort((a, b) => byText(key(a), key(b)));
    const used = new Set([data.settings.currency, ...data.accounts.map((a) => a.currency), ...data.categories.map((c) => c.currency)]);
    return [
      ["Currencies used", all.filter((c) => used.has(c))],
      ["Major currencies", all.filter((c) => !used.has(c) && POPULAR.includes(c))],
      ["Other currencies", all.filter((c) => !used.has(c) && !POPULAR.includes(c))],
    ];
  }, [rates, text, by, t.locale, data.rates, fixed, data.settings.currency, data.accounts, data.categories]);
  const shown = sections.filter(([, codes]) => codes.length);
  // One flat, virtualized list: the headings and the rows; only what is on the screen is drawn. The rows of
  // a section sit on one tinted card (the first and the last round its corners).
  const rows = useMemo(
    () =>
      shown.flatMap(([title, codes]): Row[] => [
        ...(title ? [{ kind: "head" as const, title }] : []),
        ...codes.map((code, i) => ({ kind: "code" as const, code, first: i === 0, last: i === codes.length - 1 })),
      ]),
    [shown],
  );
  const offsets = useMemo(() => {
    const out: number[] = [];
    let y = 0;
    for (const r of rows) out.push(y), (y += rowHeight(r));
    return out;
  }, [rows]);
  // The letters at the right edge: each letter leads to its first currency (in the last section that has it, the
  // alphabetical one); the strip is only for the full list, not for search results.
  const listRef = useRef<FlatList<Row>>(null);
  const letters = useMemo((): [string, number][] => {
    if (text.trim()) return [];
    const found = new Map<string, number>();
    let inSection = new Set<string>();
    rows.forEach((r, i) => {
      if (r.kind === "head") return void (inSection = new Set());
      const letter = (by === "code" ? r.code : sortKey(r.code, t.locale)).charAt(0).toUpperCase();
      if (letter && !inSection.has(letter)) inSection.add(letter), found.set(letter, i);
    });
    return [...found].sort((a, b) => byText(a[0], b[0]));
  }, [rows, by, text, t.locale]);
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginHorizontal: 17, marginBottom: 8, paddingHorizontal: 14, borderWidth: 1, borderColor: p.line, borderRadius: 14, backgroundColor: p.bg }}>
        <Icon name="search" size={20} color={p.muted} />
        <TextInput value={text} onChangeText={setText} placeholder={t.t("Code, name or country")} placeholderTextColor={p.muted} autoCorrect={false} style={{ flex: 1, minHeight: 48, color: p.ink, fontSize: 16, paddingVertical: 0 }} />
      </View>
      <View style={{ flexDirection: "row", gap: 8, paddingTop: 6, paddingBottom: 4, paddingHorizontal: 17 }}>
        {SORTS.map(([id, label]) => (
          <Pressable key={id} accessibilityRole="button" accessibilityState={{ selected: by === id }} onPress={() => (rates ? setOwn(id) : run((tx) => (tx.setSettings({ currencySort: id }), true)))} style={{ height: 34, paddingHorizontal: 16, alignItems: "center", justifyContent: "center", borderRadius: 17, borderWidth: 1, borderColor: by === id ? p.accent : p.line, backgroundColor: by === id ? alpha(p.accent, 0.12) : "transparent" }}>
            <Text numberOfLines={1} style={{ color: by === id ? p.accentInk : p.ink, fontSize: 14, fontWeight: by === id ? "600" : "400" }}>{t.t(label)}</Text>
          </Pressable>
        ))}
      </View>
      <View style={{ flex: 1 }}>
      <FlatList
        ref={listRef}
        data={rows}
        keyExtractor={(r) => (r.kind === "head" ? "h:" + r.title : r.code)}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={14}
        maxToRenderPerBatch={16}
        windowSize={13}
        // Every row and heading has a fixed height, so the list knows where any row is without drawing the ones
        // before it: a fast fling lands on rows that are drawn at once, not on empty space being measured.
        getItemLayout={(_rows, index) => ({ length: rowHeight(rows[index]), offset: offsets[index] ?? 0, index })}
        contentContainerStyle={{ paddingTop: 8, paddingLeft: 16, paddingRight: letters.length > 1 ? 34 : 16, paddingBottom: 16 }}
        renderItem={({ item }) =>
          item.kind === "head" ? (
            <View style={{ height: HEAD_HEIGHT, justifyContent: "flex-end", paddingBottom: 8, paddingHorizontal: 4 }}>
              <Text numberOfLines={1} style={{ color: p.muted, fontSize: 14, fontWeight: "500" }}>{t.t(item.title)}</Text>
            </View>
          ) : (
            <View style={{ height: rowHeight(item), paddingTop: item.first ? 4 : 0, paddingBottom: item.last ? 4 : 0 }}>
              <CurrencyRow code={item.code} chosen={item.code === value} locale={t.locale} onPick={onPick} rate={rates ? rateText(data.rates[item.code]) : undefined} locked={rates && fixed.includes(item.code)} />
            </View>
          )
        }
        ListEmptyComponent={<Text style={{ color: p.muted, textAlign: "center", padding: 24 }}>{t.t("No currencies found")}</Text>}
      />
      {letters.length > 1 ? <LetterStrip letters={letters} onJump={(row) => listRef.current?.scrollToOffset({ offset: offsets[row] ?? 0, animated: false })} /> : null}
      </View>
    </View>
  );
}

// The strip of letters: a tap or a drag along it jumps to the letter; the letter under the finger grows and a big
// copy of it shows to the left. When there are more letters than fit, every n-th one is shown.
function LetterStrip({ letters, onJump }: { letters: [string, number][]; onJump: (row: number) => void }) {
  const p = usePalette();
  const [height, setHeight] = useState(0);
  const [active, setActive] = useState<{ letter: string; y: number } | null>(null);
  const step = height > 0 ? Math.max(1, Math.ceil((letters.length * 15) / height)) : 1;
  const shown = letters.filter((_l, i) => i % step === 0);
  const live = useRef({ shown, height, onJump });
  live.current = { shown, height, onJump };
  const touch = (y: number) => {
    const { shown: list, height: h } = live.current;
    if (!list.length || h <= 0) return;
    const i = Math.min(list.length - 1, Math.max(0, Math.floor((y / h) * list.length)));
    const [letter, row] = list[i];
    setActive((a) => (a?.letter === letter ? a : { letter, y: ((i + 0.5) * h) / list.length }));
    live.current.onJump(row);
  };
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => touch(e.nativeEvent.locationY),
      onPanResponderMove: (e) => touch(e.nativeEvent.locationY),
      onPanResponderRelease: () => setActive(null),
      onPanResponderTerminate: () => setActive(null),
    }),
  ).current;
  return (
    <>
      <View {...pan.panHandlers} onLayout={(e) => setHeight(e.nativeEvent.layout.height)} style={{ position: "absolute", top: 8, bottom: 8, right: 0, width: 30, justifyContent: "center" }}>
        {shown.map(([letter]) => (
          <View key={letter} pointerEvents="none" style={{ height: height > 0 ? height / shown.length : 15, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ color: active?.letter === letter ? p.accentInk : p.muted, fontSize: active?.letter === letter ? 15 : 11, fontWeight: active?.letter === letter ? "700" : "500" }}>{letter}</Text>
          </View>
        ))}
      </View>
      {active ? (
        <View pointerEvents="none" style={{ position: "absolute", right: 44, top: active.y + 8 - 30, width: 60, height: 60, borderRadius: 30, backgroundColor: p.accent, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ color: "#ffffff", fontSize: 28, fontWeight: "600" }}>{active.letter}</Text>
        </View>
      ) : null}
    </>
  );
}

type Row = { kind: "head"; title: string } | { kind: "code"; code: string; first: boolean; last: boolean };
// Heights of the list's pieces (dp): a heading, a currency row (the first and last of a card are 4 dp taller).
const HEAD_HEIGHT = 44;
const ROW_HEIGHT = 56;
const rowHeight = (r: Row | undefined): number => (!r ? ROW_HEIGHT : r.kind === "head" ? HEAD_HEIGHT : ROW_HEIGHT + (r.first ? 4 : 0) + (r.last ? 4 : 0));

const CurrencyRow = memo(function CurrencyRow({ code, chosen, locale, onPick, rate, locked }: { code: string; chosen: boolean; locale: string; onPick: (code: string) => void; rate?: string; locked?: boolean }) {
  const p = usePalette();
  const sign = currencySign(code);
  const name = currencyName(code, locale);
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={`${name} ${code}`}
      accessibilityState={{ selected: chosen }}
      onPress={() => onPick(code)}
      style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 14, height: ROW_HEIGHT, paddingVertical: 6, paddingHorizontal: 18, borderRadius: 14, backgroundColor: pressed || chosen ? p.tint : "transparent" })}
    >
      {rate === undefined ? <View style={{ width: 23, height: 23, borderRadius: 12, borderWidth: 2, borderColor: chosen ? p.accent : p.muted, alignItems: "center", justifyContent: "center" }}>{chosen ? <View style={{ width: 11, height: 11, borderRadius: 6, backgroundColor: p.accent }} /> : null}</View> : null}
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={{ color: p.ink, fontSize: 16 }}>{name}</Text>
        <Text style={{ color: p.muted, fontSize: 12 }}>{code}</Text>
      </View>
      {rate === undefined ? (
        <Text style={{ minWidth: 45, textAlign: "right", color: p.ink, fontSize: 16 }}>{sign === code ? "" : sign}</Text>
      ) : (
        <>
          {locked ? <LockMark color={p.accent} /> : null}
          <Text style={{ color: p.ink, fontSize: 16 }}>{rate}</Text>
        </>
      )}
    </Pressable>
  );
});

// The padlock of an edited rate: a solid rounded body with a keyhole under a round shackle.
function LockMark({ color }: { color: string }) {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24">
      <Path fill={color} d="M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1 1.71 0 3.1 1.39 3.1 3.1v2z" />
    </Svg>
  );
}
