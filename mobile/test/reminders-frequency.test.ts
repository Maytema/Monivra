import assert from "node:assert/strict";
import { test } from "node:test";
import { createEmptyData } from "../src/domain/datafile.ts";
import { upcomingReminders } from "../src/domain/reminders.ts";
import { fixture } from "./support/helpers.ts";

const plan = (settings: Record<string, unknown>) => {
  const data = createEmptyData("en");
  data.settings = { ...data.settings, notifications: true, periodic: true, notificationTime: "20:00", ...settings } as typeof data.settings;
  return upcomingReminders(data, "2026-12-01", "12:00", { days: 70, limit: 200 }).map((r) => r.day);
};

test("every day: a reminder each day", () => {
  assert.equal(plan({ notificationFrequency: "Every day" }).length, 71);
});

test("custom days: only the chosen days of the week", () => {
  const days = plan({ notificationFrequency: "Custom", notificationDays: [1, 3] });
  assert.ok(days.length > 15);
  for (const d of days) assert.ok([1, 3].includes(new Date(d + "T12:00:00Z").getUTCDay()));
});

test("every month: the day a month starts on", () => {
  assert.deepEqual(plan({ notificationFrequency: "Every month", monthStart: 5 }), ["2026-12-05", "2027-01-05", "2027-02-05"]);
  assert.deepEqual(plan({ notificationFrequency: "Every month", monthStart: 1 }), ["2026-12-01", "2027-01-01", "2027-02-01"]);
});

test("reminders before scheduled payments stop when they are turned off", () => {
  const base = fixture("withSchedules");
  const scheduled = base.scheduled.map((item) => ({ ...item, reminder: { before: 0, unit: "Days" as const, time: "09:00" } }));
  const run = (extra: Record<string, unknown>) => upcomingReminders({ ...base, scheduled, settings: { ...base.settings, notifications: true, periodic: false, ...extra } }, "2000-01-01", "00:00", { days: 40000 });
  assert.ok(run({}).length > 0);
  assert.equal(run({ paymentReminders: false }).length, 0);
});
