// The scheduled payments page (js/screens/scheduled-budgets.js): days with their payments, each with its
// time, repeat, reminder and fees under the row; the sort dialog; the button that creates a payment
// (date, time, repeat, reminder, then the usual chooser); and the question about payments that are far
// behind (add what was missed, or carry on from the next occurrence).
import { useState } from "react";
import { Text, View } from "react-native";
import { Pressable } from "../ui/pressable.tsx";
import { Stack } from "expo-router";
import { accountById, categoryById } from "../domain/ledger.ts";
import { applyFees } from "../domain/money.ts";
import { earliestScheduleDate } from "../domain/operations.ts";
import { missedPayments, reminderForTime, settleMissed } from "../domain/scheduled.ts";
import type { Recurrence, Reminder, ScheduledPayment } from "../domain/types.ts";
import { appStore, useCommand, useLedger, useMoney, usePalette, useT } from "../ui/app-context.tsx";
import { openCalendar, PrimaryPill, TextButton } from "../ui/calendar-sheet.tsx";
import { confirmDialog, DialogActions, DialogTitle, optionDialog } from "../ui/dialogs.tsx";
import { SelectionBar, useSelection, useSelectionHeader } from "../ui/selection.tsx";
import { deleteOperations } from "../domain/operations.ts";
import { Button, Card, Icon, Label, Screen } from "../ui/kit.tsx";
import { Fab, useFabCollapse } from "../ui/parts.tsx";
import { sheets, useCloseLayer } from "../ui/sheets.tsx";
import { timeLabel } from "../ui/time-dialog.tsx";
import { Spot } from "../ui/spotlight.tsx";
import { alpha, mix } from "../ui/theme.ts";
import { EmptyState } from "../ui/empty-state.tsx";
import { openAddMenu } from "./add-menu.tsx";
import { openEditor } from "./editor/editor-sheet.tsx";
import { openRecurrence, openReminder, openTime } from "./editor/options.tsx";
import { OperationRow } from "./operation-row.tsx";

const REPEAT: Record<string, [string, string]> = {
  Days: ["Every day", "Every {n} days"],
  Weeks: ["Every week", "Every {n} weeks"],
  Months: ["Every month", "Every {n} months"],
  Years: ["Every year", "Every {n} years"],
};

function useRuleText() {
  const t = useT();
  const recurText = (r: Recurrence): string => {
    const [one, many] = REPEAT[r.unit] ?? ["", ""];
    const weekdays = r.unit === "Weeks" && r.days.length ? " · " + r.days.map((n) => t.weekday(n, "short")).join(", ") : "";
    return (r.every === 1 ? t.t(one) : t.tc(one, many, r.every)) + weekdays + (r.remaining === null ? "" : ` (${t.t("Remaining: {n}", { n: r.remaining })})`);
  };
  const reminderText = (r: Reminder): string => (r.before === 0 ? t.t("On the same day at {time}", { time: timeLabel(r.time, t.locale) }) : t.t("{interval} before at {time}", { interval: `${r.before} ${t.t(r.unit)}`, time: timeLabel(r.time, t.locale) }));
  return { recurText, reminderText };
}

// What goes under a payment: fees with the net amount, time, repeat and reminder.
function Details({ item }: { item: ScheduledPayment }) {
  const data = useLedger();
  const p = usePalette();
  const t = useT();
  const money = useMoney();
  const { recurText, reminderText } = useRuleText();
  const account = accountById(data, item.from || item.to);
  const { steps, net } = applyFees(item.amount, item.fees);
  const line = (icon: string, text: string, key: string) => (
    <View key={key} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 3 }}>
      <Icon name={icon} size={20} color={p.accentInk} />
      <Text style={{ flex: 1, color: p.accentInk, fontSize: 15 }}>{text}</Text>
    </View>
  );
  const rules = [item.time ? line("clock", timeLabel(item.time, t.locale), "t") : null, item.recur ? line("repeat", recurText(item.recur), "r") : null, item.reminder ? line("bell", reminderText(item.reminder), "b") : null].filter(Boolean);
  if (!rules.length && !item.fees?.length) return null;
  return (
    <View style={{ marginLeft: 56, marginBottom: 8 }}>
      {item.fees?.length ? (
        <View style={{ paddingVertical: 6, marginBottom: 4, borderTopWidth: 1, borderBottomWidth: 1, borderColor: p.line }}>
          {steps.map(({ fee, delta }) => (
            <View key={fee.kind} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 3 }}>
              <Icon name="link" size={20} color={p.ink} />
              <Text style={{ flex: 1, color: p.ink, fontSize: 15 }}>
                {t.t(fee.kind === "tax" ? "Tax" : "Commission")} ({fee.add ? "+" : "−"}
                {fee.percent && fee.percent > 0 ? `${fee.percent} %` : fee.value})
              </Text>
              <Text style={{ color: delta < 0 ? p.negativeInk : p.positiveInk, fontSize: 15 }}>{money(Math.abs(delta), account?.currency)}</Text>
            </View>
          ))}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 3 }}>
            <Icon name={account?.icon ?? "wallet"} size={20} color={account?.color ?? p.muted} />
            <Text style={{ flex: 1, color: p.muted, fontSize: 15 }}>{t.t("Operation")}</Text>
            <Text style={{ color: p.muted, fontSize: 15 }}>{money(net, account?.currency)}</Text>
          </View>
        </View>
      ) : null}
      {rules.length ? <View style={{ paddingVertical: 2 }}>{rules}</View> : null}
    </View>
  );
}

// "Select date": the date, then time, repeat and reminder as tiles, then the chooser of the payment.
function CreateDialog() {
  const p = usePalette();
  const t = useT();
  const close = useCloseLayer();
  const today = appStore().env.clock.today();
  const earliest = earliestScheduleDate(today);
  const [setup, setSetup] = useState<{ date: string; time: string; recur: Recurrence | null; reminder: Reminder | null }>({ date: earliest, time: appStore().env.clock.time(), recur: null, reminder: null });
  const { recurText, reminderText } = useRuleText();
  const tile = (icon: string, title: string, value: string | null, onPress: () => void, on = !!value) => (
    <Pressable key={title} accessibilityRole="button" onPress={onPress} style={{ flexDirection: "row", alignItems: "center", gap: 16, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: on ? mix(p.accent, p.line, 0.6) : p.line, backgroundColor: on ? mix(p.accent, p.bg, 0.1) : "transparent" }}>
      <Icon name={icon} size={28} color={p.ink} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: p.muted, fontSize: 12 }}>{t.t(title)}</Text>
        <Text style={{ color: p.ink, fontSize: 16 }}>{value ?? t.t("Turned off")}</Text>
      </View>
    </Pressable>
  );
  const changeTime = (time: string) => setSetup((s) => ({ ...s, time, reminder: reminderForTime(s.reminder, s.time, time) }));
  const dateTitle = `${t.weekday(setup.date)}, ${t.day(setup.date, true)}`;
  return (
    <View>
      <DialogTitle>{t.t("Select date")}</DialogTitle>
      <View style={{ gap: 10 }}>
        {tile("calendar", "Date", dateTitle, () => openCalendar(setup.date, (date) => setSetup((s) => ({ ...s, date })), earliest), true)}
        {tile("clock", "Time", timeLabel(setup.time, t.locale), () => openTime(setup.time, changeTime), true)}
        {tile("repeat", "Recur", setup.recur && recurText(setup.recur), () => openRecurrence(setup.recur, (recur) => setSetup((s) => ({ ...s, recur }))))}
        {tile("bell", "Reminder", setup.reminder && reminderText(setup.reminder), () => openReminder(setup.reminder, setup.time, (reminder) => setSetup((s) => ({ ...s, reminder }))))}
      </View>
      <DialogActions>
        <TextButton label="Cancel" onPress={close} />
        <PrimaryPill
          label="Complete"
          onPress={() => {
            close();
            openAddMenu({ date: setup.date, time: setup.time, recur: setup.recur, reminder: setup.reminder });
          }}
        />
      </DialogActions>
    </View>
  );
}
const openCreate = (): number => sheets.open(<CreateDialog />, "dialog");

export function ScheduledScreen() {
  const data = useLedger();
  const p = usePalette();
  const t = useT();
  const run = useCommand();
  const env = appStore().env;
  const fab = useFabCollapse();
  const selection = useSelection();
  const [descending, setDescending] = useState(false);
  const missed = missedPayments(data.scheduled, env);
  const cmp = (x: string, y: string) => (x < y ? -1 : x > y ? 1 : 0);
  const sorted = [...data.scheduled].sort((a, b) => (descending ? cmp(b.date, a.date) : cmp(a.date, b.date)) || cmp(a.time ?? "", b.time ?? ""));
  const dates = [...new Set(sorted.map((o) => o.date))];
  const dayTitle = (date: string) => `${t.day(date)}, ${t.weekday(date)}`;
  const sort = () =>
    optionDialog<"asc" | "desc">(
      "Sort by date",
      [
        { value: "asc", label: "Ascending date" },
        { value: "desc", label: "Descending date" },
      ],
      descending ? "desc" : "asc",
      (v) => setDescending(v === "desc"),
    );
  const remove = (ids: string[]) =>
    confirmDialog("Delete the selected scheduled payments?", () => run((tx) => (deleteOperations(tx, ids, true), true)) && selection.clear(), true, "Delete");
  const header = useSelectionHeader(selection, sorted.map((o) => o.id), {
          title: t.t("Scheduled payments"),
          headerRight: () => (
            <Pressable accessibilityRole="button" accessibilityLabel={t.t("Sort by date")} onPress={sort} style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}>
              <Icon name={descending ? "sortReverse" : "sort"} size={24} color={p.ink} />
            </Pressable>
          ),
        });
  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <Stack.Screen
        options={header}
      />
      <Screen padded={false} onScroll={fab.onScroll}>
        {missed.map(({ item, count }) => (
          <View key={"m" + item.id} style={{ paddingHorizontal: 16, paddingTop: 12 }}>
            <Card>
              <Label>{t.t("A payment is far behind")}</Label>
              <Text style={{ color: p.ink, fontSize: 16 }}>{categoryById(data, item.category)?.name ?? accountById(data, item.to)?.name ?? "?"}</Text>
              <Label>{t.t("Missed occurrences: {n}", { n: count })}</Label>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Button label="Add what was missed" onPress={() => run((tx, e) => settleMissed(tx, item.id, true, e))} />
                </View>
                <View style={{ flex: 1 }}>
                  <Button label="Skip" kind="outline" onPress={() => run((tx, e) => settleMissed(tx, item.id, false, e))} />
                </View>
              </View>
            </Card>
          </View>
        ))}
        {dates.length ? (
          <View style={{ paddingHorizontal: 16, paddingBottom: 96 }}>
            {dates.map((date) => (
              <View key={date}>
                <Text style={{ color: p.ink, fontSize: 17, textAlign: "center", paddingTop: 22, paddingBottom: 8, paddingHorizontal: 5 }}>{dayTitle(date)}</Text>
                {sorted
                  .filter((o) => o.date === date)
                  .map((o) => (
                    <Spot key={o.id} id={o.id} reach={8}>
                      {/* The tint of a chosen payment covers all of it: the row, its fees and its schedule lines. */}
                      <View style={{ marginTop: 8, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 18, borderWidth: selection.chosen.has(o.id) ? 1.5 : 1, borderColor: selection.chosen.has(o.id) ? p.accent : p.line, backgroundColor: selection.chosen.has(o.id) ? alpha(p.accent, 0.13) : "transparent" }}>
                        <OperationRow
                          op={o}
                          data={data}
                          spot={false}
                          tinted={false}
                          selecting={selection.on}
                          selected={selection.chosen.has(o.id)}
                          onPress={() => (selection.on ? selection.toggle(o.id) : openEditor({ id: o.id, scheduled: true }))}
                          onLongPress={() => selection.hold(o.id)}
                        />
                        <Pressable accessibilityRole="button" onPress={() => (selection.on ? selection.toggle(o.id) : openEditor({ id: o.id, scheduled: true }))} onLongPress={() => selection.hold(o.id)}>
                          <Details item={o} />
                        </Pressable>
                      </View>
                    </Spot>
                  ))}
              </View>
            ))}
          </View>
        ) : (
          <EmptyState kind="scheduled" title="Scheduled payments will be here" hint="Create your first scheduled payment" action="Create" onAction={openCreate} />
        )}
      </Screen>
      {dates.length && !selection.on ? <Fab label="Add" collapsed={fab.collapsed} onPress={openCreate} /> : null}
      {selection.on ? <SelectionBar actions={[["trash", "Delete", () => remove([...selection.chosen])]]} /> : null}
    </View>
  );
}
