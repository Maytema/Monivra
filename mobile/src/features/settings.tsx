// Settings (js/screens/settings.js, more/settings-pages.js): the list of sections, and under it the pages of
// formatting, styles and elements, notifications, security, privacy, backups and rates. One route shows
// a page by its name; the pages are described here as a table, as in the first application.
import { useEffect, useState, type ReactNode } from "react";
import { Platform, ScrollView, Text, useWindowDimensions, View } from "react-native";
import { Pressable } from "../ui/pressable.tsx";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { changeMainCurrency } from "../domain/accounts.ts";
import { formatNumber, NUMBER_FORMATS } from "../domain/money.ts";
import type { Settings } from "../domain/types.ts";
import { LANGUAGES } from "../i18n/index.ts";
import { biometricAvailable, biometricState, biometricUnlock } from "../platform/lock.ts";
import { systemAccent } from "../platform/native.ts";
import { notificationsAllowed, notificationState, sendTestNotification } from "../platform/notifications.ts";
import { appStore, useCommand, useLedger, useMoney, usePalette, useT } from "../ui/app-context.tsx";
import { TextButton, PrimaryPill } from "../ui/calendar-sheet.tsx";
import { openCurrencySheet } from "../ui/currency-sheet.tsx";
import { confirmDialog, DialogActions, DialogTitle, optionDialog, optionSheet, showInfo, toast } from "../ui/dialogs.tsx";
import { THEME_COLORS } from "../ui/icon-groups.ts";
import { DEFAULT_ACCENT, mix } from "../ui/theme.ts";
import { Icon, RadioMark } from "../ui/kit.tsx";
import { openMonthStart } from "../ui/period-dialog.tsx";
import { Footnote, SettingRow, SwitchRow } from "../ui/rows.tsx";
import { sheets, useCloseLayer } from "../ui/sheets.tsx";
import { Sortable } from "../ui/sortable.tsx";
import { WeekdayChips, weekdayLetters } from "../ui/weekday-chips.tsx";
import { openTime } from "./editor/options.tsx";
import { timeLabel } from "../ui/time-dialog.tsx";
import { enableBiometric, pinSet, setLock } from "./lock.tsx";

type Key = keyof Settings & string;

function useSetting() {
  const data = useLedger();
  const run = useCommand();
  const set = (patch: Partial<Settings>) => run((tx) => (tx.setSettings(patch), true));
  return { data, s: data.settings, set };
}

// A row with the current choice under its title that opens a list of options.
function OptionsRow<V extends string | number>({ label, k, options, sheetTitle, dialogTitle }: { label: string; k: Key; options: readonly (readonly [V, string, string?])[]; sheetTitle?: string; dialogTitle?: string }) {
  const { s, set } = useSetting();
  const current = options.find(([v]) => v === s[k]);
  const choices = options.map(([v, l, icon]) => ({ value: String(v), label: l, icon }));
  const pick = (v: string) => set({ [k]: typeof options[0]?.[0] === "number" ? Number(v) : v });
  const open = () => (sheetTitle ? optionSheet<string>(sheetTitle, choices, String(s[k]), pick) : optionDialog<string>(dialogTitle ?? label, choices, String(s[k]), pick));
  return <SettingRow title={label} caption={current?.[1] ?? String(s[k])} onPress={() => void open()} chevron={false} />;
}

function Switch({ label, k, hint }: { label: string; k: Key; hint?: string }) {
  const { s, set } = useSetting();
  return <SwitchRow label={label} hint={hint} value={!!s[k]} onChange={(on) => set({ [k]: on })} />;
}

// ---- Formatting -------------------------------------------------------------------------------------
function CurrencyFormat() {
  const { s, set } = useSetting();
  const p = usePalette();
  const t = useT();
  const close = useCloseLayer();
  const [draft, setDraft] = useState({ numberFormat: s.numberFormat, currencyFirst: s.currencyFirst, groupDigits: s.groupDigits, decimal: s.decimal });
  const toggles = [
    ["Currency symbol first", "currencyFirst"],
    ["Group by 3 digits", "groupDigits"],
    ["Two decimal places", "decimal"],
  ] as const;
  return (
    <View>
      <DialogTitle>{t.t("Currency format")}</DialogTitle>
      {NUMBER_FORMATS.map((id) => (
        <Pressable key={id} accessibilityRole="radio" accessibilityState={{ selected: draft.numberFormat === id }} onPress={() => setDraft({ ...draft, numberFormat: id })} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 12 }}>
          <Text style={{ flex: 1, color: p.ink, fontSize: 16 }}>{`${formatNumber(123456789, id, true, 2)} ${s.currency}`}</Text>
          <RadioMark on={draft.numberFormat === id} />
        </Pressable>
      ))}
      {toggles.map(([label, key]) => (
        <SwitchRow key={key} label={label} value={draft[key]} onChange={(on) => setDraft({ ...draft, [key]: on })} />
      ))}
      <DialogActions>
        <TextButton label="Cancel" onPress={close} />
        <PrimaryPill
          label="Save"
          onPress={() => {
            set(draft);
            close();
          }}
        />
      </DialogActions>
    </View>
  );
}

function Formatting() {
  const { s } = useSetting();
  const run = useCommand();
  const money = useMoney();
  return (
    <>
      <SettingRow title="Main currency" caption={s.currency} onPress={() => openCurrencySheet(s.currency, (code) => void run((tx) => (changeMainCurrency(tx, code), true)))} />
      <SettingRow title="Currency format" caption={money(12345678900, s.currency)} onPress={() => sheets.open(<CurrencyFormat />, "sheet")} />
      <Switch label="Hide cents" k="hideCents" hint="Amounts are shown rounded to whole units" />
      <OptionsRow label="Date format" dialogTitle="Select date format" k="dateFormat" options={[["month", "Month | day | year"], ["day", "Day | month | year"], ["iso", "Year | month | day"]]} />
      <SettingRow title="Start of month" caption={String(s.monthStart)} onPress={openMonthStart} />
      <OptionsRow label="First day of week" dialogTitle="Select first day of week" k="weekStart" options={[[1, "Monday"], [2, "Tuesday"], [3, "Wednesday"], [4, "Thursday"], [5, "Friday"], [6, "Saturday"], [0, "Sunday"]]} />
    </>
  );
}

// ---- Styles and elements ----------------------------------------------------------------------------
const go = (page: string) => () => router.push({ pathname: "/settings-page", params: { page } });

// The colours of the application, four in a row: each in a soft tile of its own tint; the chosen one shows a white
// disc with a check mark in the colour.
function ColorTheme() {
  const { s, set } = useSetting();
  const p = usePalette();
  const { width } = useWindowDimensions();
  // Four to a row, sizes in whole pixels: a circle given as a share of its tile sat off the centre.
  const gap = 12;
  const tile = Math.floor((width - 32 - gap * 3) / 4);
  const dot = Math.round(tile * 0.7);
  const mark = Math.round(dot * 0.52);
  const t = useT();
  // The system colour follows the wallpaper (Android 12+); where the phone has none, the card says so when tapped.
  const system = systemAccent();
  const dynamic = !!s.dynamicAccent && !!system;
  const isDefault = !dynamic && s.accent === DEFAULT_ACCENT;
  // A change of colour redraws the whole application (about a tenth of a second), so the check mark moves at once, on a
  // choice of the page's own, and the colour is applied right after; the mark then goes back to the real state.
  const real = dynamic ? "dynamic" : isDefault ? "default" : s.accent;
  const [chosen, setChosen] = useState<string | null>(null);
  const shown = chosen ?? real;
  const choose = (key: string, patch: Partial<Settings>) => {
    setChosen(key);
    setTimeout(() => (set(patch), setChosen(null)), 30);
  };
  const wide = (label: string, color: string, on: boolean, press: () => void) => (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} onPress={press} style={{ width: "100%", padding: 12, borderRadius: 22, backgroundColor: mix(color, p.bg, 0.14) }}>
      <View style={{ minHeight: 64, borderRadius: 14, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", backgroundColor: color }}>
        <Text style={{ flex: 1, color: "#ffffff", fontSize: 18, fontWeight: "600" }}>{t.t(label)}</Text>
        {on ? (
          <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: "#ffffff", alignItems: "center", justifyContent: "center" }}>
            <Icon name="check" size={20} color={color} />
          </View>
        ) : null}
      </View>
    </Pressable>
  );
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap, padding: 16 }}>
      {wide("Default", DEFAULT_ACCENT, shown === "default", () => choose("default", { accent: DEFAULT_ACCENT, dynamicAccent: false }))}
      {wide("Dynamic theme", dynamic && system ? system : p.accent, shown === "dynamic", () => (system ? choose("dynamic", { accent: system, dynamicAccent: true }) : showInfo(t.t("Works on Android 12 and newer. Your Android: {version}", { version: String((Platform.constants as { Release?: string }).Release ?? "") }), "Dynamic theme", "Got it")))}
      {THEME_COLORS.map((c) => {
        const on = shown === c;
        return (
          <Pressable key={c} accessibilityRole="button" accessibilityLabel={c} accessibilityState={{ selected: on }} onPress={() => choose(c, { accent: c, dynamicAccent: false })} style={{ width: tile, height: tile, borderRadius: 22, backgroundColor: mix(c, p.bg, 0.14), alignItems: "center", justifyContent: "center" }}>
            <View style={{ width: dot, height: dot, borderRadius: dot / 2, backgroundColor: c, alignItems: "center", justifyContent: "center" }}>
              {on ? (
                <View style={{ width: mark, height: mark, borderRadius: mark / 2, backgroundColor: "#ffffff", alignItems: "center", justifyContent: "center" }}>
                  <Icon name="check" size={20} color={c} />
                </View>
              ) : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

function Language() {
  const { s, set } = useSetting();
  const p = usePalette();
  return (
    <>
      {LANGUAGES.map((l) => (
        <Pressable key={l.code} accessibilityRole="radio" accessibilityState={{ selected: s.language === l.code }} onPress={() => set({ language: l.code })} style={{ flexDirection: "row", alignItems: "center", minHeight: 56, paddingHorizontal: 18 }}>
          <Text style={{ flex: 1, color: p.ink, fontSize: 16 }}>{l.name}</Text>
          <RadioMark on={s.language === l.code} />
        </Pressable>
      ))}
    </>
  );
}

const STATS_BLOCKS = [
  ["flow", "Cash flow", "Difference between income and expenses"],
  ["scheduled", "Scheduled payments", "List of scheduled operations amounts for expenses, incomes and transfers"],
  ["bar", "Charts", "Graph of expenses or income in the form of vertical lines"],
  ["average", "Average values", "Average values for the selected period"],
  ["donut", "Diagram", "Pie chart with percentages by category"],
  ["categories", "Categories", "List of categories with percentages, values and horizontal bars"],
  ["tags", "Tags", "List of tags with amounts and percentages of the period total"],
] as const;

// The blocks of the statistics screen, each switched on and off with a line saying what it shows; the order is on a page of its own.
function StatsSettings() {
  const { s, set } = useSetting();
  return (
    <>
      <SettingRow title="Order of statistics blocks" caption="Changing the order of blocks on the statistics screen" onPress={go("statsOrder")} />
      {STATS_BLOCKS.map(([id, name, hint]) => (
        <SwitchRow key={id} label={name} hint={hint} value={s.stats.includes(id)} onChange={(on) => set({ stats: on ? [...s.stats, id] : s.stats.filter((x) => x !== id) })} />
      ))}
    </>
  );
}

// The order of the blocks on the statistics screen (the switched-on ones); a held row is dragged to move its block.
function StatsOrder() {
  const { s, set } = useSetting();
  const p = usePalette();
  const t = useT();
  const names = new Map<string, string>(STATS_BLOCKS.map(([id, name]) => [id, name]));
  const shown = s.stats.filter((id) => names.has(id));
  return (
    <View>
      <Text style={{ color: p.muted, fontSize: 13, textAlign: "center", paddingTop: 8, paddingBottom: 6 }}>{t.t("Long press on an element to change its position")}</Text>
      <View style={{ paddingHorizontal: 16 }}>
        <Sortable
          items={shown}
          keyOf={(id) => id}
          onReorder={(ids) => set({ stats: ids })}
          render={(id) => (
            <View style={{ minHeight: 52, marginVertical: 5, borderRadius: 14, borderWidth: 1, borderColor: p.line, alignItems: "center", justifyContent: "center", backgroundColor: p.bg }}>
              <Text style={{ color: p.ink, fontSize: 16 }}>{t.t(names.get(id) ?? id)}</Text>
            </View>
          )}
        />
      </View>
    </View>
  );
}

const NOTIFICATION_STATES = {
  granted: "Allowed: reminders of scheduled payments come as notifications of the device, also when the app is closed.",
  default: "Not asked yet: allow notifications when you switch them on.",
  denied: "Blocked in the Android settings: there will be no reminders. Allow notifications for Monivra in the Android settings to get them.",
} as const;

// ---- Notifications, security, privacy -----------------------------------------------------------------
// How often the periodic reminder comes, in the row's caption.
function frequencyText(s: Settings, t: ReturnType<typeof useT>): string {
  if (s.notificationFrequency === "Every month") return t.t("Every month");
  if (s.notificationFrequency !== "Custom") return t.t("Every day");
  const days = Array.from({ length: 7 }, (_, i) => (s.weekStart + i) % 7).filter((d) => s.notificationDays.includes(d));
  return days.map((d) => weekdayLetters(t.weekday(d, "short"))).join(", ");
}

// Every day, chosen days of the week (the chips show only while that choice is on) or once a month, on the day a month starts.
function FrequencySheet() {
  const { s, set } = useSetting();
  const p = usePalette();
  const t = useT();
  const close = useCloseLayer();
  const [mode, setMode] = useState<"Every day" | "Custom" | "Every month">(s.notificationFrequency === "Custom" || s.notificationFrequency === "Every month" ? s.notificationFrequency : "Every day");
  const [days, setDays] = useState<number[]>(s.notificationDays);
  const rows: readonly (readonly [typeof mode, string, string | undefined])[] = [
    ["Every day", "Every day", undefined],
    ["Custom", "Specific days", undefined],
    ["Every month", "Every month", t.t("On day {n}, when your month starts", { n: s.monthStart })],
  ];
  return (
    <View>
      <DialogTitle>{t.t("Frequency")}</DialogTitle>
      {rows.map(([value, label, caption]) => (
        <View key={value}>
          <Pressable accessibilityRole="radio" accessibilityState={{ selected: mode === value }} onPress={() => setMode(value)} style={{ flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 12 }}>
            <RadioMark on={mode === value} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: p.ink, fontSize: 16 }}>{t.t(label)}</Text>
              {caption ? <Text style={{ color: p.muted, fontSize: 13, marginTop: 2 }}>{caption}</Text> : null}
            </View>
          </Pressable>
          {value === "Custom" && mode === "Custom" ? (
            <View style={{ marginBottom: 8, marginLeft: 34, paddingVertical: 14, paddingHorizontal: 10, borderRadius: 16, backgroundColor: p.soft }}>
              <WeekdayChips value={days} onChange={setDays} />
            </View>
          ) : null}
        </View>
      ))}
      <DialogActions>
        <TextButton label="Cancel" onPress={close} />
        <PrimaryPill
          label="OK"
          minWidth={96}
          onPress={() => {
            if (mode === "Custom" && days.length === 0) return toast(t.t("Choose at least one weekday"));
            set({ notificationFrequency: mode, notificationDays: days });
            close();
          }}
        />
      </DialogActions>
    </View>
  );
}

// Notifications, second page: the reminder that comes by itself, at a time on chosen days.
function NotificationsPeriodic() {
  const { s, set } = useSetting();
  const t = useT();
  return (
    <>
      <Switch label="Periodic reminders" k="periodic" hint="A reminder comes by itself at the chosen time, on the chosen days." />
      <SettingRow title="Time" caption={timeLabel(s.notificationTime, t.locale)} onPress={() => openTime(s.notificationTime, (time) => set({ notificationTime: time }))} />
      <SettingRow title="Frequency" caption={frequencyText(s, t)} onPress={() => sheets.open(<FrequencySheet />, "sheet")} chevron={false} />
    </>
  );
}

// Notifications, third page: reminders before scheduled payments (on unless turned off); the time of each is set in the payment.
function NotificationsReminders() {
  const { s, set } = useSetting();
  return <SwitchRow label="Reminders about scheduled payments" hint="A reminder comes before a payment, as set in the payment itself." value={s.paymentReminders !== false} onChange={(on) => set({ paymentReminders: on })} />;
}

function Notifications() {
  const { s, set } = useSetting();
  const t = useT();
  // What the system lets the application do (js/screens/more/settings-pages.js NOTIFICATION_STATES).
  const [state, setState] = useState<"granted" | "default" | "denied" | null>(null);
  useEffect(() => {
    void notificationState().then(setState).catch(() => setState(null));
  }, [s.notifications]);
  return (
    <>
      <SwitchRow
        label="Notifications"
        hint="Allows reminders to come as notifications of the device."
        value={!!s.notifications}
        onChange={async (on) => {
          if (!on) return void set({ notifications: false });
          if (await notificationsAllowed(true)) set({ notifications: true });
          else showInfo("Allow notifications for Monivra in the system settings.", "Notifications are not allowed");
        }}
      />
      {state ? <Footnote>{NOTIFICATION_STATES[state]}</Footnote> : null}
      <SettingRow title="Periodic" caption={s.periodic ? `${frequencyText(s, t)}, ${timeLabel(s.notificationTime, t.locale)}` : t.t("Off")} onPress={go("notificationsPeriodic")} />
      <SettingRow title="Reminders" caption={s.paymentReminders === false ? t.t("Off") : t.t("Scheduled payments")} onPress={go("notificationsReminders")} />
      <SettingRow
        title="Run notification"
        icon="bell"
        onPress={() =>
          void sendTestNotification(s.language)
            .then((sent) => (sent ? toast(t.t("Notification sent")) : showInfo("Allow notifications for Monivra in the system settings.", "Notifications are not allowed")))
            .catch(() => toast(t.t("Notifications are not allowed")))
        }
      />
      <Footnote>Android may deliver a reminder a few minutes late to save battery. A payment itself is added to your operations when you open Monivra, with the date and time it was set for.</Footnote>
    </>
  );
}

// How long the application may stay out of sight before it asks for the PIN again (seconds).
const LOCK_DELAYS: readonly (readonly [number, string])[] = [
  [0, "Immediately"], [5, "After 5 seconds"], [10, "After 10 seconds"], [30, "After 30 seconds"],
  [60, "After 1 minute"], [120, "After 2 minutes"], [300, "After 5 minutes"], [600, "After 10 minutes"],
];

function Security() {
  const { s, set } = useSetting();
  const t = useT();
  const pinOn = pinSet(s.pin);
  // The fingerprint row: not there on a phone without a sensor.
  const [bio, setBio] = useState<"unsupported" | "notEnrolled" | "available" | null>(null);
  useEffect(() => {
    void biometricState().then(setBio);
  }, []);
  const pinPage = (mode: "set" | "remove", then?: "biometric") => router.push({ pathname: "/pin-setup", params: then ? { mode, then } : { mode } });
  // Without a PIN there are two switches only; either one opens the PIN page, and the fingerprint one goes on to switch itself on.
  return (
    <>
      <SwitchRow label="PIN code protection" hint="Ask for a PIN code when the app opens." value={pinOn} onChange={() => pinPage(pinOn ? "remove" : "set")} />
      {bio === "unsupported" ? null : (
        <SwitchRow
          label="Biometrics protection"
          hint={bio === "notEnrolled" ? "Not set up on this phone" : "Unlock with a fingerprint or face instead of typing the PIN."}
          value={pinOn && !!s.biometric}
          onChange={async (on) => {
            if (!on) return void set({ biometric: false });
            if (!(await biometricAvailable())) return void toast(t.t("Set up a fingerprint or face in your phone settings first"));
            if (pinOn) return void (await enableBiometric(t));
            pinPage("set", "biometric");
          }}
        />
      )}
      {pinOn ? (
        <>
          <Switch label="Lock when reopening" k="relock" hint="Ask for the PIN again when you come back to the app after the delay below." />
          <OptionsRow label="Lock delay" k="lockDelay" options={LOCK_DELAYS} sheetTitle="Choose lock delay" />
          <SettingRow title="Lock now" icon="lock" onPress={() => setLock({ locked: true })} />
          {!s.relock ? <Footnote>The app asks for the PIN only when it starts. Turn on “Lock when reopening” to lock it when you switch to another app or to the home screen; the delay below then applies.</Footnote> : null}
          <Footnote>The PIN only hides the screen; data on the device is not encrypted.</Footnote>
          <Footnote>The fingerprint or face check is made by Android; Monivra never sees or keeps it. It opens the lock screen like the PIN does and does not encrypt your data.</Footnote>
        </>
      ) : null}
    </>
  );
}

function Privacy() {
  return (
    <>
      <Switch label="Hide preview" k="hidePreview" hint="Cover the screen while the app is in the background" />
      <OptionsRow label="Hidden values" dialogTitle="Select what to hide" k="hiddenValues" options={[["Hide all", "Hide all"], ["Balances only", "Balances only"]]} />
    </>
  );
}

function Backups() {
  const t = useT();
  return (
    <>
      <SettingRow title="Saved backups" caption="Create and restore data from automatic local copies" onPress={() => router.push({ pathname: "/data", params: { page: "backups" } })} />
      <Switch label="Save locally" k="autoBackup" hint="Copy the data locally once a day. This increases the size of the data on the device. Only the latest copies are stored." />
      <SettingRow
        title="Delete all local data copies"
        caption="Delete all local backups from storage. Deleted data cannot be restored."
        chevron={false}
        onPress={() =>
          appStore().backups().length
            ? confirmDialog("Delete all saved backups? They cannot be restored.", () => (appStore().deleteData("backups"), toast(t.t("Backups deleted"))), false, "Delete")
            : toast(t.t("There is nothing to delete"))
        }
      />
    </>
  );
}

// ---- The table of pages ---------------------------------------------------------------------------------
interface Page {
  title: string;
  body: () => ReactNode;
}

const PAGES: Record<string, Page> = {
  formatting: { title: "Formatting", body: () => <Formatting /> },
  styles: {
    title: "Styles and elements",
    body: () => (
      <>
        <SettingRow title="Global" caption="Appearance of the entire application" onPress={go("stylesGlobal")} />
        <SettingRow title="Bottom navigation" caption="Bottom navigation elements style" onPress={go("stylesNavigation")} />
        <SettingRow title="Elements" caption="Presence on screens" onPress={go("stylesElements")} />
        <SettingRow title="Language" caption="Interface language" onPress={go("stylesLanguage")} />
      </>
    ),
  },
  stylesGlobal: {
    title: "Global",
    body: () => (
      <>
        <OptionsRow label="Interface mode" dialogTitle="Select interface mode" k="theme" options={[["system", "As in the system"], ["light", "Light"], ["dark", "Dark"]]} />
        <SettingRow title="Color theme" caption="Color change for the entire application" onPress={go("stylesColor")} />
      </>
    ),
  },
  stylesColor: { title: "Color theme", body: () => <ColorTheme /> },
  stylesNavigation: {
    title: "Bottom navigation",
    body: () => <OptionsRow label="Element names" dialogTitle="Select names mode" k="navLabels" options={[["always", "Always show", "textBig"], ["active", "Show only for selected", "textOne"], ["never", "Never show", "textNone"]]} />,
  },
  stylesElements: {
    title: "Elements",
    body: () => (
      <>
        <SettingRow title="Operations list" caption="Elements on the operations list screen" onPress={go("elementsOperations")} />
        <SettingRow title="Statistics" caption="Elements on the statistics screen" onPress={go("elementsStatistics")} />
        <SettingRow title="Accounts" caption="Displaying accounts" onPress={go("elementsAccounts")} />
        <SettingRow title="Categories" caption="Displaying categories" onPress={go("elementsCategories")} />
        <SettingRow title="Keyboard" caption="Keyboard inside the application" onPress={go("elementsKeyboard")} />
      </>
    ),
  },
  stylesLanguage: { title: "Language", body: () => <Language /> },
  elementsStatistics: { title: "Statistics screen", body: () => <StatsSettings /> },
  statsOrder: { title: "Order of statistics blocks", body: () => <StatsOrder /> },
  elementsOperations: { title: "Operations list screen", body: () => <Switch label="Opening and closing balance" k="opening" hint="Shows the opening and closing balance on the operations list screen." /> },
  elementsAccounts: { title: "Accounts", body: () => <Switch label="Big accounts" k="bigAccounts" hint="If enabled, the display style of accounts becomes larger." /> },
  elementsCategories: {
    title: "Categories",
    body: () => (
      <>
        <Switch label="Categories in one column" k="oneColumn" hint="If enabled, categories are shown in a single column." />
        <Switch label="Category selection in one column" k="onePicker" hint="If enabled, the category selection sheet is shown in a single column." />
        <Switch label="Show subcategories" k="subcategories" hint="If enabled, subcategories can be chosen in operations and are shown in the category sheet." />
      </>
    ),
  },
  elementsKeyboard: { title: "Keyboard", body: () => <Switch label="Reverse number order" k="reverseKeys" hint="If enabled, the numbers are arranged in reverse order as in a calculator. If it is turned off, in the usual way as on a regular keyboard." /> },
  notifications: { title: "Notifications", body: () => <Notifications /> },
  notificationsPeriodic: { title: "Periodic", body: () => <NotificationsPeriodic /> },
  notificationsReminders: { title: "Reminders", body: () => <NotificationsReminders /> },
  security: { title: "Security", body: () => <Security /> },
  privacy: { title: "Privacy", body: () => <Privacy /> },
  backups: { title: "Backups", body: () => <Backups /> },
};

export function SettingsPage() {
  const { page } = useLocalSearchParams<{ page: string }>();
  const p = usePalette();
  const t = useT();
  const def = PAGES[page ?? ""];
  if (!def) return null;
  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <Stack.Screen options={{ title: t.t(def.title) }} />
      <ScrollView keyboardShouldPersistTaps="handled">{def.body()}</ScrollView>
    </View>
  );
}

const SECTIONS = [
  ["Formatting", "Main currency, currency format", "receipt", "formatting"],
  ["Styles and elements", "Colour, decorations and themes", "sun", "styles"],
  ["Backups", "Saving data to local backups", "archive", "backups"],
  ["Notifications", "Status, schedule", "bell", "notifications"],
  ["Security", "Protection of the application from outsiders", "lock", "security"],
  ["Privacy", "Hide values from outsiders", "shield", "privacy"],
] as const;

export function SettingsScreen() {
  const p = usePalette();
  const t = useT();
  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <Stack.Screen options={{ title: t.t("Settings") }} />
      <ScrollView>
        {SECTIONS.map(([label, caption, icon, page]) => (
          <SettingRow tall key={page} title={label} caption={caption} icon={icon} onPress={go(page)} />
        ))}
        <SettingRow tall title="Exchange rates" caption="Update and edit" icon="transfer" onPress={() => router.push("/rates")} />
      </ScrollView>
    </View>
  );
}
