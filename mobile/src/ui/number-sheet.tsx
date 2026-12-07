// The sheet with a digit keypad for a plain number (js/ui/number-picker.js `numberPicker`): an exchange rate or a
// day. `onDone` gets the typed text; returning false keeps the sheet open.
import { useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { Pressable } from "./pressable.tsx";
import { keypadDigits } from "../domain/keypad.ts";
import { useLedger, usePalette, useT } from "./app-context.tsx";
import { CaretText } from "./caret-text.tsx";
import { Icon } from "./kit.tsx";
import { sheets, useCloseLayer } from "./sheets.tsx";
import { mix } from "./theme.ts";

interface Options {
  decimal?: boolean;
  maxLength?: number;
}

function Key({ label, onPress, onLongPress, flex = 1, confirm = false, disabled = false, children }: { label: string; onPress: () => void; onLongPress?: () => void; flex?: number; confirm?: boolean; disabled?: boolean; children: ReactNode }) {
  const p = usePalette();
  return (
    <Pressable feedback accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} onLongPress={onLongPress} delayLongPress={380} style={({ pressed }) => ({ flex, minHeight: 54, borderRadius: 15, alignItems: "center", justifyContent: "center", opacity: disabled ? 0.4 : 1, backgroundColor: confirm ? mix(p.accent, p.bg, 0.18) : pressed ? mix(p.accent, p.bg, 0.1) : p.key })}>
      {children}
    </Pressable>
  );
}

// The keys of a number sheet (js/ui/number-picker.js digitPadHtml): three columns of digits, the zero (and the dot) below,
// and a column with the backspace and the confirm check. Used by the number sheet and the PIN sheet.
export function DigitPad({ onKey, onClear, onConfirm, decimal = false, dotDisabled = false, confirmLabel = "Save", confirmDisabled = false }: { onKey: (key: string) => void; onClear?: () => void; onConfirm: () => void; decimal?: boolean; dotDisabled?: boolean; confirmLabel?: string; confirmDisabled?: boolean }) {
  const data = useLedger();
  const p = usePalette();
  const t = useT();
  const digits = keypadDigits(data.settings.reverseKeys ?? false);
  const key = (d: string) => (
    <Key key={d} label={d} onPress={() => onKey(d)}>
      <Text style={{ color: p.ink, fontSize: 29 }}>{d}</Text>
    </Key>
  );
  const row = (i: number) => <View key={i} style={{ flexDirection: "row", gap: 8 }}>{[0, 1, 2].map((j) => key(digits[i + j] as string))}</View>;
  return (
    <View style={{ flexDirection: "row", gap: 8 }}>
      <View style={{ flex: 3, gap: 8 }}>
        {row(0)}
        {row(3)}
        {row(6)}
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Key label="0" flex={decimal ? 2 : 3} onPress={() => onKey("0")}>
            <Text style={{ color: p.ink, fontSize: 29 }}>0</Text>
          </Key>
          {decimal ? (
            <Key label="." disabled={dotDisabled} onPress={() => onKey(".")}>
              <Text style={{ color: p.ink, fontSize: 29 }}>.</Text>
            </Key>
          ) : null}
        </View>
      </View>
      <View style={{ flex: 1, gap: 8 }}>
        <Key label={t.t("Backspace")} onPress={() => onKey("⌫")} {...(onClear ? { onLongPress: onClear } : {})}>
          <Icon name="backspace" size={26} color={p.ink} />
        </Key>
        <Pressable accessibilityRole="button" accessibilityLabel={t.t(confirmLabel)} accessibilityState={{ disabled: confirmDisabled }} onPress={onConfirm} style={{ flex: 1, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: mix(p.accent, p.bg, 0.18), opacity: confirmDisabled ? 0.4 : 1 }}>
          <Icon name="check" size={30} color={p.accentInk} />
        </Pressable>
      </View>
    </View>
  );
}

function NumberSheet({ title, value, options, onDone }: { title: string; value: string; options: Options; onDone: (text: string) => boolean | void }) {
  const p = usePalette();
  const t = useT();
  const close = useCloseLayer();
  const [text, setText] = useState(value);
  const [fresh, setFresh] = useState(value !== "");
  // The caret: null while it stands at the end, a place after the person tapped one.
  const [caret, setCaret] = useState<number | null>(null);
  const put = (next: string, at: number) => {
    setText(next);
    setCaret(at >= next.length ? null : at);
  };
  const press = (k: string) => {
    const base = fresh && k !== "⌫" ? "" : text;
    const at = fresh ? base.length : Math.min(caret ?? base.length, base.length);
    setFresh(false);
    if (k === "⌫") return at === 0 ? undefined : put(base.slice(0, at - 1) + base.slice(at), at - 1);
    if (k === "." && (!options.decimal || base.includes("."))) return put(base, at);
    if (base.length >= (options.maxLength ?? 12)) return put(base, at);
    const add = k === "." && !base ? "0." : k;
    put(base.slice(0, at) + add + base.slice(at), at + add.length);
  };
  const clear = () => {
    setFresh(false);
    put("", 0);
  };
  return (
    <View>
      {/* No title above the number (the owner, 2026-11-22: the sheet takes less room); the name stays for screen readers. */}
      <View accessibilityLabel={t.t(title)} accessibilityLiveRegion="polite" style={{ alignItems: "center", justifyContent: "center", paddingVertical: 16, minHeight: 72 }}>
        <CaretText text={text} caret={caret ?? text.length} onCaret={(at) => (setFresh(false), setCaret(at >= text.length ? null : at))} size={32} color={p.ink} />
      </View>
      <DigitPad onKey={press} onClear={clear} decimal={options.decimal} dotDisabled={text.includes(".")} onConfirm={() => onDone(text) !== false && close()} />
    </View>
  );
}

export const openNumberSheet = (title: string, value: string, onDone: (text: string) => boolean | void, options: Options = {}): number => sheets.open(<NumberSheet title={title} value={value} options={options} onDone={onDone} />, "sheet");
