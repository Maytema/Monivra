// The list of exchange rates to edit (the first application's "Edit exchange rates"). It is the application's own currency
// list (ui/currency-sheet.tsx), in its rates form: the rate and a lock for an edited one on each row. A tap opens the
// dialog to change the rate; the way back to the automatic one is in the dialog.
import { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { Stack } from "expo-router";
import { Pressable } from "../ui/pressable.tsx";
import { appStore, useCommand, useLedger, usePalette, useT } from "../ui/app-context.tsx";
import { TextButton } from "../ui/calendar-sheet.tsx";
import { CurrencyList } from "../ui/currency-sheet.tsx";
import { currencyName } from "../ui/currency-names.ts";
import { DialogActions, DialogTitle, toast } from "../ui/dialogs.tsx";
import { cleanDecimal, rateText } from "../ui/number-text.ts";
import { sheets, useCloseLayer } from "../ui/sheets.tsx";
import { fetcher } from "../platform/network.ts";

export function RatesEditScreen() {
  const p = usePalette();
  const t = useT();
  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <Stack.Screen options={{ title: t.t("Edit rates") }} />
      <CurrencyList rates onPick={(code) => (code === "KGS" ? toast("KGS is the base currency (1)") : void sheets.open(<RateDialog code={code} />, "dialog", { keyboard: true }))} />
    </View>
  );
}

// "1 US Dollar (USD) = [rate] Kyrgyzstani Som (KGS)", with the way back to the automatic rate for an edited one. The field opens
// with the cursor at the end, so a digit can be taken off or changed on its own.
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
        <TextInput value={text} onChangeText={(v) => setText(cleanDecimal(v))} keyboardType="decimal-pad" autoFocus style={{ color: p.ink, fontSize: 16, borderWidth: 1, borderColor: p.accent, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 11 }} />
      </View>
      {kept ? (
        <Pressable accessibilityRole="button" onPress={() => void automatic()} style={{ alignSelf: "flex-start", paddingVertical: 12 }}>
          <Text style={{ color: p.accentInk, fontSize: 14, fontWeight: "600" }}>{t.t("Reset to automatic")}</Text>
        </Pressable>
      ) : null}
      <DialogActions>
        <TextButton label="Cancel" onPress={close} />
        <TextButton label="Complete" onPress={done} />
      </DialogActions>
    </View>
  );
}
