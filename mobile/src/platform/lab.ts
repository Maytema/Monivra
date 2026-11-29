// Speed-check lab build only (EXPO_PUBLIC_LAB=1, the "Monivra Lab" application): the lines the application writes as "[perf] …" are
// also kept in memory with their time, so a test running inside the phone can read what the application did; the plan
// of the test is kept in a file, because every step of it starts in a new process (a real cold start).
import { Platform } from "react-native";
import { File, Paths } from "expo-file-system";
import { now } from "./perf.ts";
import { labProcessAge } from "./native.ts";

export const LAB_BUILD = process.env.EXPO_PUBLIC_LAB === "1";

// ---- The variants that can be compared (flags of platform/lab-flags.ts) ----------------------------------------------------------
export const VARIANTS = [
  { id: "base", title: "Base (as in the application)", flags: "" },
  { id: "nhs", title: "No height gate + staggered neighbours", flags: "noheight,stagger" },
  { id: "iconfont", title: "Icons as a font", flags: "iconfont" },
] as const;
export type VariantId = (typeof VARIANTS)[number]["id"];
export const variantOf = (id: string) => VARIANTS.find((v) => v.id === id) ?? VARIANTS[0];

// ---- The lines ----------------------------------------------------------------------------------------------------------------------
export interface Line {
  t: number;
  text: string;
}
const lines: Line[] = [];
let installed = false;
// console.log is wrapped once: a "[perf] …" line is kept and still goes on to the system log.
export function installCapture(): void {
  if (!LAB_BUILD || installed) return;
  installed = true;
  const original = console.log.bind(console);
  console.log = (...args: unknown[]) => {
    const first = args[0];
    if (typeof first === "string" && first.startsWith("[perf] ")) {
      lines.push({ t: now(), text: first.slice(7) });
      if (lines.length > 30000) lines.splice(0, 10000);
    }
    original(...args);
  };
}
installCapture();

export const mark = (text: string): void => console.log(`[perf] ${text}`);
export const linesSince = (t0: number): Line[] => lines.filter((l) => l.t >= t0);
export const bundleAge = LAB_BUILD ? labProcessAge() : 0;

// The tab bar gives its press functions here, so the test presses a tab by the same code a finger does.
export const tabPress: Record<string, () => void> = {};

// ---- Numbers read from the lines -----------------------------------------------------------------------------------------------------
export interface Stalls {
  count: number;
  sum: number;
  max: number;
}
export function stallsIn(list: Line[], from: number, to: number): Stalls {
  const out = { count: 0, sum: 0, max: 0 };
  for (const l of list) {
    if (l.t < from || l.t > to) continue;
    const m = /^stall ([\d.]+)ms/.exec(l.text);
    if (!m) continue;
    const ms = Number(m[1]);
    out.count += 1;
    out.sum += ms;
    out.max = Math.max(out.max, ms);
  }
  return { count: out.count, sum: Math.round(out.sum), max: Math.round(out.max) };
}
// Time of the first line after `from` that matches `re` (null when none came before `to`).
export function firstAfter(list: Line[], from: number, to: number, re: RegExp): number | null {
  const found = list.find((l) => l.t >= from && l.t <= to && re.test(l.text));
  return found ? Math.round(found.t - from) : null;
}
export const pathOf = (tab: string): string => (tab === "index" ? "/" : `/${tab}`);

// ---- The saved state ----------------------------------------------------------------------------------------------------------------
export interface TabResult {
  reached: number | null; // press → the tab is the current route
  content: number | null; // press → the deck's content is mounted (tabs with a period deck)
  current: number | null; // press → the page in front is committed
  stalls: Stalls;
}
export interface StepResult {
  variant: string;
  round: number;
  ready: number; // process start → the application is drawn (cold start)
  bundle: number; // process start → the bundle starts running
  tabs: Record<string, TabResult>;
  fast: { stalls: Stalls; shown: string; expected: string; dropped: number };
}
export interface TouchResult {
  variant: string;
  seconds: number;
  presses: number;
  dropped: number;
  lost: number;
  reached: number[];
  content: number[];
  stalls: Stalls;
}
export interface LabState {
  flags: string; // the variant the next process runs
  plan: { variant: string; round: number }[];
  next: number; // the step the next process runs (== plan.length: finished)
  results: StepResult[];
  touch: TouchResult[];
  startedAt: string;
  ops: number; // operations in the ledger when the test started
  device: string;
  note?: string; // what the person should know (the restart did not work)
  // The step that is being run and where it was: a process that finds this still set did not finish it (the step was cut off, or the
  // restart it asked for did not bring the next process up).
  inflight?: { step: number; phase: "step" | "restarting"; at: string };
  tries?: Record<number, number>; // how many times a step was cut off
  log?: string[]; // what happened, with the time, newest last: shown on the Lab page
}

const stateFile = () => new File(Paths.document, "lab-state.json");
export async function loadState(): Promise<LabState | null> {
  try {
    const file = stateFile();
    if (!file.exists) return (mark("lab state: no file"), null);
    const state = JSON.parse(await file.text()) as LabState;
    mark(`lab state loaded: step ${state.next}/${state.plan.length}, results ${state.results.length}, inflight ${state.inflight ? `${state.inflight.phase} ${state.inflight.step}` : "none"}`);
    return state;
  } catch (error) {
    mark(`lab state: could not be read (${String(error)})`);
    return null;
  }
}
export async function saveState(state: LabState): Promise<void> {
  const file = stateFile();
  if (file.exists) file.delete();
  file.create();
  await file.write(JSON.stringify(state));
  mark(`lab state saved: step ${state.next}/${state.plan.length}, results ${state.results.length}, inflight ${state.inflight ? `${state.inflight.phase} ${state.inflight.step}` : "none"}`);
}
export function addLog(state: LabState, text: string): LabState {
  const at = new Date().toTimeString().slice(0, 8);
  return { ...state, log: [...(state.log ?? []), `${at} ${text}`].slice(-40) };
}
export const emptyState = (flags = ""): LabState => ({ flags, plan: [], next: 0, results: [], touch: [], startedAt: "", ops: 0, device: deviceName() });

export function deviceName(): string {
  const c = (Platform.constants ?? {}) as unknown as Record<string, unknown>;
  return `${String(c.Brand ?? "")} ${String(c.Model ?? "")} · Android ${String(c.Release ?? "")}`.trim();
}
// The flags of this process: the step being run, else the variant chosen by hand.
export function currentFlags(state: LabState | null): string {
  if (!state) return "";
  const step = state.plan[state.next];
  return step ? variantOf(step.variant).flags : state.flags;
}
export const running = (s: LabState | null): boolean => !!s && s.next < s.plan.length;

// Three runs of each variant in an order that balances drift: round 1 base, nhs, iconfont; round 2 reversed; round 3 as round 1.
export function makePlan(runs = 3): { variant: string; round: number }[] {
  const ids = VARIANTS.map((v) => v.id as string);
  const plan: { variant: string; round: number }[] = [];
  for (let r = 1; r <= runs; r++) for (const id of r % 2 ? ids : [...ids].reverse()) plan.push({ variant: id, round: r });
  return plan;
}

// ---- Summary ------------------------------------------------------------------------------------------------------------------------------
const med = (xs: number[]): number | null => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)] ?? null;
};
const range = (xs: number[]): string => (xs.length ? `${med(xs)} (${Math.min(...xs)}–${Math.max(...xs)})` : "—");
const nums = (xs: (number | null | undefined)[]): number[] => xs.filter((x): x is number => typeof x === "number");

export function summarize(state: LabState): string {
  const out: string[] = [`${state.device}`, `Operations in the ledger: ${state.ops}`, ""];
  for (const v of VARIANTS) {
    const rs = state.results.filter((r) => r.variant === v.id);
    if (!rs.length) continue;
    out.push(`${v.title} — ${rs.length} runs, median (min–max), ms`);
    out.push(`  cold start to drawn: ${range(rs.map((r) => r.ready))}`);
    for (const tab of ["categories", "operations", "statistics", "more", "index"]) {
      const t = rs.map((r) => r.tabs[tab]);
      const first = tab !== "index";
      out.push(`  ${first ? "first visit" : "revisit"} ${tab}: shown ${range(nums(t.map((x) => x?.reached)))}, content ${range(nums(t.map((x) => x?.content)))}, JS busy ${range(t.map((x) => x?.stalls.sum ?? 0))}`);
    }
    out.push(`  12 quick taps: JS busy ${range(rs.map((r) => r.fast.stalls.sum))}, longest pause ${range(rs.map((r) => r.fast.stalls.max))}, wrong tab at the end ${rs.filter((r) => r.fast.shown !== r.fast.expected).length}/${rs.length}, taps dropped ${rs.reduce((a, r) => a + r.fast.dropped, 0)}`);
  }
  for (const t of state.touch) {
    out.push("", `Touch, ${variantOf(t.variant).title}, ${t.seconds} s: taps ${t.presses}, dropped as repeats ${t.dropped}, no tab change ${t.lost}, shown ${range(t.reached)} ms, content ${range(t.content)} ms, JS busy ${t.stalls.sum} ms in ${t.stalls.count} pauses (longest ${t.stalls.max})`);
  }
  return out.join("\n");
}

// A JavaScript error is kept in the state file with its text and stack (the Lab page shows it), then goes on to the normal handler.
// The write is asked for first and waited for a moment: a fatal error ends the process right after.
export function installErrorCapture(): void {
  if (!LAB_BUILD) return;
  const utils = (globalThis as unknown as { ErrorUtils?: { getGlobalHandler(): (e: unknown, fatal?: boolean) => void; setGlobalHandler(h: (e: unknown, fatal?: boolean) => void): void } }).ErrorUtils;
  if (!utils) return;
  const original = utils.getGlobalHandler();
  utils.setGlobalHandler((error, fatal) => {
    const text = error instanceof Error ? `${error.message}\n${(error.stack ?? "").split("\n").slice(0, 6).join("\n")}` : String(error);
    let passed = false;
    const pass = () => {
      if (passed) return;
      passed = true;
      original(error, fatal);
    };
    void loadState()
      .then((state) => saveState(addLog(state ?? emptyState(), `${fatal ? "FATAL " : ""}JavaScript error: ${text}`)))
      .catch(() => undefined)
      .finally(pass);
    setTimeout(pass, 700);
  });
}
installErrorCapture();
