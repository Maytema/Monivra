// The sheet to choose a currency (js/ui/currency-picker.js): a search field (code, sign, name or country), the
// order of the list (by name or by code), and sections: used, major, other. The chosen currency is marked.
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, PanResponder, Text, TextInput, View } from "react-native";
import { Pressable } from "./pressable.tsx";
import { CURRENCIES } from "../domain/currencies.ts";
import { useCommand, useLedger, usePalette, useT } from "./app-context.tsx";
import { byText, currencyName, currencySign, searchCurrencies, sortKey } from "./currency-names.ts";
import { sheets, useCloseLayer } from "./sheets.tsx";
import Svg, { Path } from "react-native-svg";
import { Icon } from "./kit.tsx";
import { FullPage } from "./full-page.tsx";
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
  const close = useCloseLayer();
  const pick = (code: string) => {
    close();
    onPick(code);
  };
  // The same page as the rates page: back arrow, centred title, then the list.
  return (
    <FullPage title="Select currency" scroll={false}>
      <CurrencyList value={value} onPick={pick} />
    </FullPage>
  );
}

// The list itself: the search, the order, the sections, the rows. `rates`: the list of the exchange rates to edit: the rows show
// the rate (and a lock when it was edited), the order is by name or by code, and the sections are edited, used, the others.
const NO_RATES: string[] = [];
export function CurrencyList({ value, onPick, rates = false }: { value?: string; onPick: (code: string) => void; rates?: boolean }) {
  const data = useLedger();
  const p = usePalette();
  const t = useT();
  const run = useCommand();
  const [text, setText] = useState("");
  // One list for every place: the same order (saved in the settings), the same sections. The rates page differs
  // only in what a row shows, in the section of edited currencies and in the currencies that have a rate.
  const stored = data.settings.currencySort === "code" ? "code" : "name";
  // The order changes under the finger at once; saving it in the settings follows after the list is drawn in the new order.
  const [picked, setPicked] = useState<"code" | "name" | null>(null);
  useEffect(() => setPicked((was) => (was === stored ? null : was)), [stored]);
  const by = picked ?? stored;
  const fixed = data.settings.fixedRates ?? NO_RATES;
  const sections = useMemo((): [string, string[]][] => {
    const has = (c: string) => !rates || c in data.rates;
    if (text.trim()) return [["", searchCurrencies(text, t.locale).filter(has)]];
    const key = (code: string) => (by === "code" ? code.toLowerCase() : sortKey(code, t.locale));
    const all = CURRENCIES.map((c) => c.code).filter(has).sort((a, b) => byText(key(a), key(b)));
    const used = new Set([data.settings.currency, ...data.accounts.map((a) => a.currency), ...data.categories.map((c) => c.currency)]);
    const edited = rates ? all.filter((c) => fixed.includes(c) && c !== "KGS") : [];
    const rest = all.filter((c) => !edited.includes(c));
    return [
      ["Edited currencies", edited],
      ["Currencies used", rest.filter((c) => used.has(c))],
      ["Major currencies", rest.filter((c) => !used.has(c) && POPULAR.includes(c))],
      ["Other currencies", rest.filter((c) => !used.has(c) && !POPULAR.includes(c))],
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
      <View style={{ flexDirection: "row", gap: 10, paddingTop: 6, paddingBottom: 6, paddingHorizontal: 17 }}>
        {SORTS.map(([id, label]) => (
          <Pressable key={id} accessibilityRole="button" accessibilityState={{ selected: by === id }} onPress={() => (setPicked(id), void setTimeout(() => run((tx) => (tx.setSettings({ currencySort: id }), true)), 80))} style={{ flex: 1, height: 42, alignItems: "center", justifyContent: "center", borderRadius: 21, borderWidth: 1, borderColor: by === id ? p.accent : p.line, backgroundColor: by === id ? alpha(p.accent, 0.12) : "transparent" }}>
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
        contentContainerStyle={{ paddingTop: 8, paddingLeft: 16, paddingRight: letters.length > 1 ? STRIP_WIDTH + STRIP_GAP - 4 : 16, paddingBottom: 16 }}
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

// The strip of letters: a tap or a drag along it jumps to the letter. Under the finger the letters swell like under a lens: the one
// the list is on is clearly the biggest (and the accent colour), its neighbours are only a little bigger than the rest, and they all
// bend to the left, out from under the finger; the lens grows when the finger lands and fades when it lifts. The strip is as high as
// its letters; when there are too many for the room, every n-th one is shown. The drag goes on until the finger is lifted, however
// far aside it goes (as the index of a contact list does).
const STRIP_WIDTH = 52;
const STRIP_GAP = 12;
const LETTER = 15;
const LETTER_MIN = 11;
const BUBBLE = 64;
const gauss = (d: number, sigma: number): number => Math.exp(-(d * d) / (2 * sigma * sigma));
function LetterStrip({ letters, onJump }: { letters: [string, number][]; onJump: (row: number) => void }) {
  const p = usePalette();
  const [room, setRoom] = useState(0);
  const [pos, setPos] = useState(0);
  const [amp, setAmp] = useState(0);
  // The strip is always the same height (a whole alphabet of 26 letters, or the room there is), whatever the order: the letters
  // of the two orders differ in number, they are spread over the same height, so switching the order does not move the strip.
  const total = room > 0 ? Math.min(room, 26 * LETTER) : 26 * LETTER;
  const step = Math.max(1, Math.ceil((letters.length * LETTER_MIN) / total));
  const shown = letters.filter((_l, i) => i % step === 0);
  const each = total / Math.max(1, shown.length);
  const live = useRef({ shown, each, onJump });
  live.current = { shown, each, onJump };
  const from = useRef(0);
  const last = useRef(-1);
  const level = useRef(0);
  const frame = useRef<number | null>(null);
  // The lens grows or fades in a tenth of a second.
  const fade = (to: number) => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    const start = level.current;
    const t0 = Date.now();
    const tick = () => {
      const k = Math.min(1, (Date.now() - t0) / 120);
      level.current = start + (to - start) * (1 - (1 - k) * (1 - k));
      setAmp(level.current);
      frame.current = k < 1 ? requestAnimationFrame(tick) : null;
    };
    tick();
  };
  useEffect(() => () => (frame.current !== null ? cancelAnimationFrame(frame.current) : undefined), []);
  const touch = (y: number) => {
    const { shown: list, each: size } = live.current;
    if (!list.length) return;
    const at = Math.min(list.length - 1, Math.max(0, y / size - 0.5));
    setPos(at);
    const hit = list[Math.round(at)];
    if (!hit || last.current === Math.round(at)) return;
    last.current = Math.round(at);
    live.current.onJump(hit[1]);
  };
  const end = () => {
    last.current = -1;
    fade(0);
  };
  // The place is the start of the touch plus how far the finger went down: sideways it does not matter.
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onStartShouldSetPanResponderCapture: () => true,
      onMoveShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponderCapture: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        from.current = e.nativeEvent.locationY;
        touch(from.current);
        fade(1);
      },
      onPanResponderMove: (_e, g) => touch(from.current + g.dy),
      onPanResponderRelease: end,
      onPanResponderTerminate: end,
    }),
  ).current;
  return (
    <View pointerEvents="box-none" onLayout={(e) => setRoom(e.nativeEvent.layout.height - 24)} style={{ position: "absolute", top: 0, bottom: 0, right: STRIP_GAP, width: STRIP_WIDTH, justifyContent: "center", overflow: "visible" }}>
      <View {...pan.panHandlers} style={{ width: STRIP_WIDTH, height: total, overflow: "visible" }}>
        {shown.map(([letter], i) => {
          const near = amp * gauss(Math.abs(i - pos), 0.8);
          const chosen = amp > 0.4 && Math.round(pos) === i;
          // The letters stand in a line; near the finger they come out a hair and grow a hair: the bubble is what shows the letter.
          const size = 12 + 1.5 * near;
          return (
            <View key={letter} pointerEvents="none" style={{ height: each, alignItems: "center", justifyContent: "center", transform: [{ translateX: -3 * near }] }}>
              <Text style={{ width: 30, textAlign: "center", color: chosen ? p.accentInk : p.muted, fontSize: size, lineHeight: Math.round(size * 1.4), fontWeight: chosen ? "700" : "500" }}>{letter}</Text>
            </View>
          );
        })}
        {/* The bubble: the chosen letter inside a round, slightly see-through plate, to the left of the finger so the finger does not cover it. */}
        {amp > 0.05 && shown[Math.round(pos)] ? (
          <View
            pointerEvents="none"
            style={{ position: "absolute", right: STRIP_WIDTH + 4, top: Math.max(0, Math.min(total - BUBBLE, (Math.round(pos) + 0.5) * each - BUBBLE / 2)), width: BUBBLE, height: BUBBLE, borderRadius: BUBBLE / 2, alignItems: "center", justifyContent: "center", backgroundColor: alpha(p.accent, 0.82), opacity: amp, transform: [{ scale: 0.7 + 0.3 * amp }] }}
          >
            <Text style={{ color: p.onAccent, fontSize: 32, lineHeight: 44, fontWeight: "600", textAlign: "center" }}>{shown[Math.round(pos)]?.[0]}</Text>
          </View>
        ) : null}
      </View>
    </View>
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
