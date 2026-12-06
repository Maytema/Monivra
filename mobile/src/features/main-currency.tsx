// A new main currency (Settings › Main currency). After the currency is picked: "Main currency only" changes it at once
// (the figures of the accounts and the history stay, the total is shown in the new currency); "Also the currency of all content"
// asks where to change (what is in the old main currency, or everything) and how (at the exchange rate, or keeping the figures),
// says how much it touches and changes it all in one step.
import { useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { changeMainCurrency, changeMainCurrencyWith, mainCurrencyImpact, type MainCurrencyHow, type MainCurrencyScope } from "../domain/accounts.ts";
import { convert } from "../domain/money.ts";
import { Pressable } from "../ui/pressable.tsx";
import { useCommand, useLedger, usePalette, useT } from "../ui/app-context.tsx";
import { TextButton } from "../ui/calendar-sheet.tsx";
import { confirmDialog, DialogTitle } from "../ui/dialogs.tsx";
import { Icon, RadioMark } from "../ui/kit.tsx";
import { sheets, useCloseLayer } from "../ui/sheets.tsx";
import { ChangeIcon, type ChangeIconName } from "./main-currency-icons.tsx";

export const openMainCurrencyChange = (code: string): number => sheets.open(<First code={code} />, "dialog");

// A slim pill of the dialogs: filled or outlined, one line.
function Pill({ label, onPress, outline = false, wide = true }: { label: string; onPress: () => void; outline?: boolean; wide?: boolean }) {
  const p = usePalette();
  const t = useT();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({ height: 46, borderRadius: 23, paddingHorizontal: wide ? 12 : 26, alignItems: "center", justifyContent: "center", backgroundColor: outline ? "transparent" : p.accent, borderWidth: outline ? 1 : 0, borderColor: p.accent, opacity: pressed ? 0.75 : 1 })}>
      <Text numberOfLines={1} style={{ color: outline ? p.accentInk : p.onAccent, fontSize: 15, fontWeight: "500" }}>{t.t(label)}</Text>
    </Pressable>
  );
}

function First({ code }: { code: string }) {
  const run = useCommand();
  const close = useCloseLayer();
  const t = useT();
  return (
    <View>
      <DialogTitle center>{t.t("Where to change currency?")}</DialogTitle>
      <View style={{ gap: 12, marginTop: 8 }}>
        <Pill label="Main currency only" onPress={() => close(() => void run((tx) => (changeMainCurrency(tx, code), true)))} />
        <Pill label="Also the currency of all content" outline onPress={() => close(() => void sheets.open(<Second code={code} />, "dialog"))} />
      </View>
      <View style={{ alignItems: "flex-end", marginTop: 14 }}>
        <TextButton label="Cancel" onPress={close} />
      </View>
    </View>
  );
}

type Item<T extends string> = { value: T; icon: ChangeIconName; title: string; text: string; example: string };

// A field of the form: its question above, a frame with the picture of the chosen way, its name and an arrow.
function PickField({ label, icon, value, onPress }: { label: string; icon: ChangeIconName; value: string; onPress: () => void }) {
  const p = usePalette();
  const t = useT();
  return (
    <View>
      <Text style={{ color: p.inkSoft, fontSize: 16, marginBottom: 8 }}>{t.t(label)}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={t.t(label)} onPress={onPress} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 56, paddingVertical: 8, paddingHorizontal: 14, borderRadius: 16, borderWidth: 1, borderColor: p.line, backgroundColor: pressed ? p.tint : "transparent" })}>
        <ChangeIcon name={icon} color={p.inkSoft} size={36} />
        <Text style={{ flex: 1, textAlign: "center", color: p.ink, fontSize: 16, lineHeight: 22 }}>{t.t(value)}</Text>
        <Icon name="down" size={24} color={p.ink} />
      </Pressable>
    </View>
  );
}

// The two ways of one field, as the first application shows them: a radio, a picture, the name; under it what it does and an example.
function Choice<T extends string>({ title, items, value, onPick }: { title: string; items: readonly Item<T>[]; value: T; onPick: (v: T) => void }) {
  const p = usePalette();
  const t = useT();
  const close = useCloseLayer();
  return (
    <View>
      <DialogTitle>{t.t(title)}</DialogTitle>
      {items.map((it) => (
        <Pressable key={it.value} accessibilityRole="radio" accessibilityState={{ selected: it.value === value }} onPress={() => (close(), onPick(it.value))} style={{ paddingVertical: 10 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14, paddingLeft: 4 }}>
            <RadioMark on={it.value === value} />
            <ChangeIcon name={it.icon} color={p.inkSoft} size={40} />
            <Text style={{ flex: 1, color: p.ink, fontSize: 17, lineHeight: 24 }}>{t.t(it.title)}</Text>
          </View>
          <Text style={{ color: p.inkSoft, fontSize: 15, lineHeight: 21, marginTop: 6 }}>{t.t(it.text)}</Text>
          <Text style={{ color: p.inkSoft, fontSize: 15, lineHeight: 21, marginTop: 8 }}>{t.t("For example:")}</Text>
          <Text style={{ color: p.ink, fontSize: 15, lineHeight: 21 }}>{it.example}</Text>
        </Pressable>
      ))}
      <View style={{ alignItems: "flex-end", marginTop: 12 }}>
        <TextButton label="Cancel" onPress={close} />
      </View>
    </View>
  );
}

function Second({ code }: { code: string }) {
  const t = useT();
  const data = useLedger();
  const run = useCommand();
  const close = useCloseLayer();
  const old = data.settings.currency;
  const [scope, setScope] = useState<MainCurrencyScope>("old");
  const [how, setHow] = useState<MainCurrencyHow>("rate");
  // The examples use the person's own currencies: the old main one, another one that is in use, and the new one.
  const other = [...data.accounts.map((a) => a.currency), ...data.categories.map((c) => c.currency), "USD", "EUR", "GBP"].find((c) => c !== old && c !== code) ?? "EUR";
  const one = (convert(100, old, code, data.rates) / 100).toLocaleString(t.locale, { maximumFractionDigits: 2 });
  const scopes: Item<MainCurrencyScope>[] = [
    { value: "old", icon: "scope-old", title: "Places with current main currency", text: "Change only those accounts, categories, operations, budgets whose currency corresponds to the current main currency and do not change those whose currency differs from the current main currency.", example: `${old}, ${other} → ${code}, ${other}` },
    { value: "all", icon: "scope-all", title: "Places with any currency", text: "Change all accounts, categories, operations, budgets, regardless of the selected currency, to the new currency.", example: `${old}, ${other} → ${code}, ${code}` },
  ];
  const hows: Item<MainCurrencyHow>[] = [
    { value: "rate", icon: "rate", title: "Conversion to new currency at the exchange rate.", text: "Perform a conversion from the selected currency of accounts, categories, operations, budgets to a new currency.", example: `1 ${old} → ${one} ${code}` },
    { value: "keep", icon: "keep", title: "Keep the values, but change the currency", text: "Change the currency without performing a conversion, leaving the values as is.", example: `1 ${old} → 1 ${code}` },
  ];
  const chosenScope = scopes.find((o) => o.value === scope) ?? scopes[0]!;
  const chosenHow = hows.find((o) => o.value === how) ?? hows[0]!;
  const confirm = () => {
    const n = mainCurrencyImpact(data, code, scope);
    const message = t.t("It changes: accounts {accounts}, operations {operations}, categories {categories}, budgets {budgets}. The history is rewritten.", n);
    close(() => void confirmDialog("Change the currency of the content?", () => void run((tx) => (changeMainCurrencyWith(tx, code, scope, how), true)), false, "Confirm", message));
  };
  const open = (content: ReactNode) => void sheets.open(content, "dialog");
  return (
    <View>
      <DialogTitle>{t.t("Select change method")}</DialogTitle>
      <View style={{ gap: 18 }}>
        <PickField label="Where to change currency?" icon={chosenScope.icon} value={chosenScope.title} onPress={() => open(<Choice title="Where to change currency?" items={scopes} value={scope} onPick={setScope} />)} />
        <PickField label="How to change currency?" icon={chosenHow.icon} value={chosenHow.title} onPress={() => open(<Choice title="How to change currency?" items={hows} value={how} onPick={setHow} />)} />
      </View>
      <View style={{ flexDirection: "row", justifyContent: "flex-end", alignItems: "center", gap: 10, marginTop: 24 }}>
        <TextButton label="Cancel" onPress={close} />
        <Pill label="Confirm" wide={false} onPress={confirm} />
      </View>
    </View>
  );
}
