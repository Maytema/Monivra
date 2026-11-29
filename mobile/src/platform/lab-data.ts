// Speed-check lab only: the test ledger of scripts/perf-data.mjs, made in the phone (the accounts and categories of the test fixture with
// `count` operations over the last `months` months; the same seed gives the same ledger, so two phones can be compared).
import base from "../../test/fixtures/sample.json";

interface Named {
  id: string;
  type?: string;
  archived?: boolean;
  currency?: string;
}

export function demoLedger(count: number, months = 18): string {
  let seed = 20261114;
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = <T,>(list: T[]): T => list[Math.floor(random() * list.length)] as T;
  const today = new Date();
  const day = (back: number) => new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate() - back, 12)).toISOString().slice(0, 10);
  const span = Math.round(months * 30.4);
  const accounts = (base.accounts as Named[]).filter((a) => a.type !== "Debt" && !a.archived);
  const expense = (base.categories as Named[]).filter((c) => c.type === "expense" && !c.archived);
  const income = (base.categories as Named[]).filter((c) => c.type === "income" && !c.archived);
  const tags = ["home", "work", "trip", "gift", "health"];
  const comments = ["", "", "", "Lunch", "Taxi to the office", "Weekly groceries", "Paid by card", "A longer comment that takes a second line in the list of operations"];
  const ops: unknown[] = [];
  for (let i = 0; i < count; i++) {
    const kind = random();
    const date = day(Math.floor(random() * span));
    const time = `${String(7 + Math.floor(random() * 15)).padStart(2, "0")}:${String(Math.floor(random() * 60)).padStart(2, "0")}`;
    const amount = (1 + Math.floor(random() * 400)) * 1000;
    const op = { id: `p${i}`, date, time, amount, comment: pick(comments), tags: random() < 0.15 ? [pick(tags)] : [] };
    if (kind < 0.82) ops.push({ ...op, type: "expense", from: pick(accounts).id, category: pick(expense).id });
    else if (kind < 0.94) ops.push({ ...op, type: "income", to: pick(accounts).id, category: pick(income).id, amount: amount * 10 });
    else {
      const from = pick(accounts);
      const to = accounts.filter((a) => a.id !== from.id && a.currency === from.currency);
      if (to.length) ops.push({ ...op, type: "transfer", from: from.id, to: pick(to).id, receive: op.amount });
    }
  }
  return JSON.stringify({ ...base, ops, tags, scheduled: [], budgets: [], backups: [] });
}
