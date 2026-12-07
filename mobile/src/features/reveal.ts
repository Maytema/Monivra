// Where an operation just saved is to be seen (js/screens/operations/reveal.js): whether the list on the
// screen shows it, and the way to the list or to the scheduled payments with the row lit once.
import { router } from "expo-router";
import { periodAround, operationMatchesFilters, periodBounds, emptyFilters } from "../domain/periods.ts";
import type { Operation } from "../domain/types.ts";
import { appStore } from "../ui/app-context.tsx";
import { spotlight } from "../ui/spotlight.tsx";
import { getView, setView } from "./ui-state.ts";

// The lists of operations that are on the screen now report here (a screen of the stack that is covered
// does not count).
let listing = 0;
export const listingOnTop = (on: boolean): void => void (listing = Math.max(0, listing + (on ? 1 : -1)));

const ledger = () => {
  const state = appStore().getState();
  if (state.status !== "ready") throw new Error("the ledger is not open");
  return state.data;
};

// Does the list on the screen show this operation, with its period and filters?
export function operationShown(o: Operation): boolean {
  const data = ledger();
  const { period, filters } = getView();
  const [from, to] = periodBounds(period, data.settings);
  return listing > 0 && o.date >= from && o.date <= to && operationMatchesFilters(data, o, filters);
}

// The light starts when the screen has arrived, and plays to its end wherever the person goes meanwhile.
const later = (ids: readonly string[]): void => void setTimeout(() => spotlight(ids), 380);

// The list that is on the screen turned to the period (and cleared of the filters) that show the given operations.
export function turnListTo(ids: readonly string[]): void {
  const data = ledger();
  const shown = data.ops.filter((o) => ids.includes(o.id));
  if (!shown.length) return;
  const view = getView();
  const change: Parameters<typeof setView>[0] = { period: periodAround(shown.map((o) => o.date), view.period, data.settings) };
  if (!shown.every((o) => operationMatchesFilters(data, o, view.filters))) change.filters = emptyFilters();
  setView(change);
}

// The way to the operations list from elsewhere (the banner of scheduled payments that were added): the list shows them, lit once.
export function showOperations(ids: readonly string[]): void {
  router.navigate("/operations");
  turnListTo(ids);
  later(ids);
}
