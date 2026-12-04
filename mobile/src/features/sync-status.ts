// The state of the account as the person sees it in More and in the bar above the tabs. Pure, so it can be tested.
//   closed  — this build has no account server: nothing to sign in to (the line says "Local data · Closed Beta")
//   out     — not signed in (red)
//   pending — signed in, nothing saved to the cloud yet (yellow; the bar above the tabs offers to start)
//   synced  — signed in and a copy was saved or loaded (green, with the time)
export type SyncKind = "closed" | "out" | "pending" | "synced";

export function syncKind(input: { configured: boolean; signedIn: boolean; at: number | null }): SyncKind {
  if (!input.configured) return "closed";
  if (!input.signedIn) return "out";
  return input.at === null ? "pending" : "synced";
}

// The bar above the tabs is shown once: while the account has nothing in the cloud, and until the person closes it.
export function showSyncBar(kind: SyncKind, dismissed: boolean): boolean {
  return kind === "pending" && !dismissed;
}

// "today 15:00", "yesterday 15:00" or "05.12 15:00": which day the last copy belongs to, and the time.
export function syncWhen(at: number, now: number): { day: "today" | "yesterday" | "date"; date: string; time: string } {
  const two = (n: number) => String(n).padStart(2, "0");
  const d = new Date(at);
  const time = `${two(d.getHours())}:${two(d.getMinutes())}`;
  const date = `${two(d.getDate())}.${two(d.getMonth() + 1)}`;
  const midnight = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((midnight(new Date(now)) - midnight(d)) / 86_400_000);
  return { day: days === 0 ? "today" : days === 1 ? "yesterday" : "date", date, time };
}
