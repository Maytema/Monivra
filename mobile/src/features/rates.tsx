// The exchange rates page (js/screens/rates.js plus the automatic update): the switch for automatic rates, the
// update now, the way into the list of rates to edit, and the reset of every manual edit.
import { useState } from "react";
import { Linking, ScrollView, Text, View } from "react-native";
import { router, Stack } from "expo-router";
import { fetcher } from "../platform/network.ts";
import { RATE_PROVIDERS } from "../services/rates/providers.ts";
import type { RateUpdateState } from "../services/rates/refresh.ts";
import { appStore, useCommand, useLedger, usePalette, useT } from "../ui/app-context.tsx";
import { confirmDialog, toast } from "../ui/dialogs.tsx";
import { SettingRow, SwitchRow } from "../ui/rows.tsx";

// Asks the sources for the rates now; the answer is a short toast.
export async function updateRatesNow(): Promise<void> {
  const result = await appStore().updateRates(fetcher, true);
  toast(result?.ok ? "Rates updated" : "The rates could not be updated: no source answered");
}

export function RatesScreen() {
  const data = useLedger();
  const p = usePalette();
  const t = useT();
  const run = useCommand();
  const [busy, setBusy] = useState(false);
  const state = data.settings.rateUpdate as RateUpdateState | undefined;
  const usedProviders = new Set(Object.values(state?.sources ?? {}).map((s) => s.provider));
  const update = async () => {
    setBusy(true);
    await updateRatesNow();
    setBusy(false);
  };
  const reset = () =>
    confirmDialog(
      "Reset all manual edits?",
      () => {
        run((tx) => (tx.setSettings({ fixedRates: [] }), true));
        void update();
      },
      false,
      "Reset",
      "Every edited rate becomes automatic again and the rates are updated from the internet.",
    );
  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <Stack.Screen options={{ title: t.t("Exchange rates") }} />
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
        <Text style={{ color: p.muted, fontSize: 13, textAlign: "center", paddingVertical: 12, paddingHorizontal: 18 }}>
          {state ? `${t.t("Last attempt")}: ${state.at.slice(0, 16).replace("T", " ")} UTC · ${state.ok ? t.t("updated") : t.t("no source answered")}` : ""}
        </Text>
        <SwitchRow label="Automatic rates" hint="The rates are updated by themselves once a day" value={!!data.settings.autoRates} onChange={(autoRates) => run((tx) => (tx.setSettings({ autoRates }), true))} />
        <SettingRow title={busy ? "Updating…" : "Update now"} caption="Ask the sources for the rates now" chevron={false} onPress={busy ? undefined : () => void update()} />
        <SettingRow title="Edit rates" caption="An edited rate is not changed by the automatic update" onPress={() => router.push("/rates-edit")} />
        <SettingRow title="Reset all manual edits" caption="Every edited rate becomes automatic again" chevron={false} onPress={reset} />
        {RATE_PROVIDERS.filter((x) => x.attribution && usedProviders.has(x.id)).map((x) => (
          <Text key={x.id} style={{ color: p.accentInk, fontSize: 12, paddingHorizontal: 18, paddingTop: 12 }} onPress={() => void Linking.openURL(x.attribution!.url)}>
            {x.attribution!.text}
          </Text>
        ))}
      </ScrollView>
    </View>
  );
}
