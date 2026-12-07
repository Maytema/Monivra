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

// "Today at 15:11", "Yesterday at 15:11" or "03.12 15:11": when the rates were last updated, on this phone's clock.
function stampText(iso: string, t: ReturnType<typeof useT>): string {
  const at = new Date(iso);
  const two = (n: number) => String(n).padStart(2, "0");
  const time = `${two(at.getHours())}:${two(at.getMinutes())}`;
  const day = (d: Date) => Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 86400000);
  const ago = day(new Date()) - day(at);
  if (ago === 0) return t.t("Today at {time}", { time });
  if (ago === 1) return t.t("Yesterday at {time}", { time });
  return `${two(at.getDate())}.${two(at.getMonth() + 1)} ${time}`;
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
          {state ? (state.ok ? t.t("Last refresh: {when}", { when: stampText(state.at, t) }) : t.t("The last update failed")) : ""}
        </Text>
        <SwitchRow label="Automatic rates" hint="Once a day" help={{ title: "Why did the balance change?", text: "The total balance is counted in your main currency at the current exchange rates. When the rates update, the total moves even if you did nothing.\n\nExample. Main currency: US dollar. You have 1,000 € and 500 $. In the morning 1 € = 1.05 $, so the total is 1,550 $. In the evening 1 € = 1.10 $, so the total is 1,600 $.\n\nThe amounts on your accounts stay the same (1,000 € and 500 $): only the rate changed, and the total with it. To keep a rate from changing, set your own in Edit rates." }} value={!!data.settings.autoRates} onChange={(autoRates) => run((tx) => (tx.setSettings({ autoRates }), true))} />
        <SettingRow title={busy ? "Updating…" : "Update now"} chevron={false} onPress={busy ? undefined : () => void update()} />
        <SettingRow title="Edit rates" caption="Edited rates are not updated" onPress={() => router.push("/rates-edit")} />
        <SettingRow title="Reset all manual edits" caption="Back to automatic rates" chevron={false} onPress={reset} />
        {RATE_PROVIDERS.filter((x) => x.attribution && usedProviders.has(x.id)).map((x) => (
          <Text key={x.id} style={{ color: p.muted, fontSize: 11.5, textAlign: "center", paddingHorizontal: 18, paddingTop: 24 }}>
            {x.attribution!.before}
            <Text style={{ textDecorationLine: "underline" }} onPress={() => void Linking.openURL(x.attribution!.url)}>
              {x.attribution!.name}
            </Text>
          </Text>
        ))}
      </ScrollView>
    </View>
  );
}
