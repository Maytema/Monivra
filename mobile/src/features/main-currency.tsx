// A new main currency (Settings › Main currency). After the currency is picked: "Main currency only" changes it at once
// (the figures of the accounts and the history stay, the total is shown in the new currency); "Also the currency of all content"
// asks where to change (what is in the old main currency, or everything) and how (at the exchange rate, or keeping the figures),
// says how much it touches and changes it all in one step.
import { useState } from "react";
import { View } from "react-native";
import { changeMainCurrency, changeMainCurrencyWith, mainCurrencyImpact, type MainCurrencyHow, type MainCurrencyScope } from "../domain/accounts.ts";
import { convert } from "../domain/money.ts";
import { useCommand, useLedger, useT } from "../ui/app-context.tsx";
import { TextButton } from "../ui/calendar-sheet.tsx";
import { confirmDialog, DialogActions, DialogTitle, optionDialog } from "../ui/dialogs.tsx";
import { FieldButton } from "../ui/form.tsx";
import { Button } from "../ui/kit.tsx";
import { sheets, useCloseLayer } from "../ui/sheets.tsx";

export const openMainCurrencyChange = (code: string): number => sheets.open(<First code={code} />, "dialog");

function First({ code }: { code: string }) {
  const t = useT();
  const run = useCommand();
  const close = useCloseLayer();
  return (
    <View>
      <DialogTitle center>{t.t("Where to change currency?")}</DialogTitle>
      <View style={{ gap: 12, marginTop: 8 }}>
        <Button label="Main currency only" onPress={() => close(() => void run((tx) => (changeMainCurrency(tx, code), true)))} />
        <Button label="Also the currency of all content" kind="outline" onPress={() => close(() => void sheets.open(<Second code={code} />, "dialog"))} />
      </View>
      <DialogActions>
        <TextButton label="Cancel" onPress={close} />
      </DialogActions>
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
  const sum = (n: number) => (n / 100).toLocaleString(t.locale, { maximumFractionDigits: 2 });
  const params = { old, new: code, sum: sum(convert(1000, old, code, data.rates)) };
  const scopes = [
    { value: "old" as const, label: "Places with current main currency", hint: t.t("Only what is in {old} changes, the rest stays as it is", params) },
    { value: "all" as const, label: "Places with any currency", hint: t.t("Everything changes, whatever its currency", params) },
  ];
  const hows = [
    { value: "rate" as const, label: "Conversion to new currency at the exchange rate.", hint: t.t("10 {old} → {sum} {new}", params) },
    { value: "keep" as const, label: "Keep the values, but change the currency", hint: t.t("10 {old} → 10 {new}", params) },
  ];
  const confirm = () => {
    const n = mainCurrencyImpact(data, code, scope);
    const message = t.t("It changes: accounts {accounts}, operations {operations}, categories {categories}, budgets {budgets}. The history is rewritten.", n);
    close(() => void confirmDialog("Change the currency of the content?", () => void run((tx) => (changeMainCurrencyWith(tx, code, scope, how), true)), false, "Confirm", message));
  };
  return (
    <View>
      <DialogTitle>{t.t("Select change method")}</DialogTitle>
      <View style={{ gap: 12 }}>
        <FieldButton label="Where to change currency?" value={t.t(scopes.find((o) => o.value === scope)?.label ?? "")} onPress={() => void optionDialog<MainCurrencyScope>("Where to change currency?", scopes, scope, setScope)} />
        <FieldButton label="How to change currency?" value={t.t(hows.find((o) => o.value === how)?.label ?? "")} onPress={() => void optionDialog<MainCurrencyHow>("How to change currency?", hows, how, setHow)} />
      </View>
      <DialogActions>
        <TextButton label="Cancel" onPress={close} />
        <TextButton label="Confirm" onPress={confirm} />
      </DialogActions>
    </View>
  );
}
