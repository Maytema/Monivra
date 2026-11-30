// Speed-check lab build only (EXPO_PUBLIC_LAB=1, the "Monivra Lab" application): the lines the application writes as "[perf] …" are
// also kept in memory with their time, so a test running inside the phone can read what the application did; the plan
// of the test is kept in a file, because every step of it starts in a new process (a real cold start).
import { Platform } from "react-native";
import { File, Paths } from "expo-file-system";
import { now } from "./perf.ts";
import { labProcessAge } from "./native.ts";
import { APP_VERSION } from "../application/store.ts";

export const LAB_BUILD = process.env.EXPO_PUBLIC_LAB === "1";

// ---- The variants that can be compared (flags of platform/lab-flags.ts) ----------------------------------------------------------
export const VARIANTS = [
  { id: "base", title: "Base (as in the application)", flags: "" },
  { id: "nhs", title: "No height gate + staggered neighbours", flags: "noheight,stagger" },
  { id: "nf", title: "No height gate + staggered neighbours + Add button measured at once", flags: "noheight,stagger,fabsync" },
] as const;
export type VariantId = (typeof VARIANTS)[number]["id"];
export const variantOf = (id: string) => VARIANTS.find((v) => v.id === id) ?? VARIANTS[0];

// ---- The lines ----------------------------------------------------------------------------------------------------------------------
export interface Line {
  t: number;
  text: string;
}
const lines: Line[] = [];
let rawLog: (...args: unknown[]) => void = () => undefined; // the original console.log (set by installCapture)
let installed = false;
// While quiet, "[perf] …" lines are kept in memory (the test reads them) but not sent to the system log: a line sent costs ~14 ms of the
// JavaScript thread, and the chaos and touch tests must not load the thread they measure. `mark` lines (the steps and results) are always sent.
let quiet = false;
export const setQuiet = (on: boolean): void => {
  quiet = on;
};
export function installCapture(): void {
  if (!LAB_BUILD || installed) return;
  installed = true;
  const original = console.log.bind(console);
  rawLog = original;
  console.log = (...args: unknown[]) => {
    const first = args[0];
    if (typeof first === "string" && first.startsWith("[perf] ")) {
      lines.push({ t: now(), text: first.slice(7) });
      if (lines.length > 30000) lines.splice(0, 10000);
      if (quiet) return;
    }
    original(...args);
  };
}
installCapture();

export const mark = (text: string): void => {
  lines.push({ t: now(), text });
  rawLog(`[perf] ${text}`);
};
export const linesSince = (t0: number): Line[] => lines.filter((l) => l.t >= t0);
export const bundleAge = LAB_BUILD ? labProcessAge() : 0;

// The tab bar gives its press functions here, so the test presses a tab by the same code a finger does.
export const tabPress: Record<string, () => void> = {};
// When the tab bar first gave its presses: before this moment a finger has nothing to press.
let barAt = 0;
export const getBarAt = (): number => barAt;
export function registerTab(name: string, press: () => void): void {
  if (!barAt) barAt = now();
  tabPress[name] = press;
}

// Things the autotest presses by the code a finger reaches: the swipe of the period deck in front, the eye of the header, the switch between
// expenses and income, the vertical scroll of a list.
export type LabKind = "deck" | "eye" | "sum" | "scroll";
type Entry = { call: (n?: number) => void; focused: () => boolean };
const entries: Record<LabKind, Set<Entry>> = { deck: new Set(), eye: new Set(), sum: new Set(), scroll: new Set() };
export function labRegister(kind: LabKind, call: (n?: number) => void, focused: () => boolean): () => void {
  const entry = { call, focused };
  entries[kind].add(entry);
  return () => void entries[kind].delete(entry);
}
// False when nothing of that kind is in front. `all`: every one in front (the pages of a deck each have a list), else the newest.
export function labCall(kind: LabKind, n?: number, all = false): boolean {
  let found = false;
  for (const e of [...entries[kind]].reverse())
    if (e.focused()) {
      e.call(n);
      found = true;
      if (!all) break;
    }
  return found;
}

// What a line costs: a "[perf]" line through the capturing wrapper and a plain one through the original console.log (ms each).
export function logCost(): { wrapped: number; raw: number } {
  const before = lines.length;
  let t0 = now();
  for (let i = 0; i < 200; i++) console.log("[perf] logcost probe");
  const wrapped = (now() - t0) / 200;
  lines.length = before;
  t0 = now();
  for (let i = 0; i < 200; i++) rawLog("logcost probe");
  return { wrapped: Math.round(wrapped * 1000) / 1000, raw: Math.round(((now() - t0) / 200) * 1000) / 1000 };
}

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
export interface FabResult {
  lines: number; // lines about the Add button while the tab came (more than two = it changed more than once)
  gap: number | null; // the button drawn → its name measured (the time it looks unfinished)
}
export interface TabResult {
  reached: number | null; // press → the tab is the current route
  content: number | null; // press → the deck's content is mounted (tabs with a period deck)
  current: number | null; // press → the page in front is committed
  stalls: Stalls;
  fab: FabResult;
}
// Period swipes on a deck: ten calm ones back, then ten quick ones forward.
export interface SwipeResult {
  calm: { shown: number[]; missed: number; stalls: Stalls };
  quick: { moved: number; expected: number; last: number | null; stalls: Stalls };
  fabLines: number;
}
// Ten taps of the eye 400 ms apart.
export interface EyeResult {
  latency: number[];
  missed: number;
  stalls: Stalls;
}
export interface StepResult {
  variant: string;
  round: number;
  ready: number; // process start → the application is drawn (cold start)
  bundle: number; // process start → the bundle starts running
  tabs: Record<string, TabResult>;
  fast: { stalls: Stalls; shown: string; expected: string; dropped: number };
  swipes: Record<string, SwipeResult>;
  eye: Record<string, EyeResult>;
}
// A tap on a tab `offset` ms after the tab bar was drawn in a new process.
export interface EarlyResult {
  variant: string;
  offset: number;
  bar: number; // process start → the bar drawn
  at: number; // the bar drawn → the tap (about `offset`, a little later by what the process had to do first)
  reached: number | null;
  content: number | null;
  stalls: Stalls;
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
  flags: string; // the flags that were really on in the process (not a label kept in a file)
  logLines: number; // "[perf]" lines written during the test, and what they cost (lines × the measured cost of a line, ms)
  logMs: number;
}
// 40 s of random actions from the first frame (fixed seed: the same actions for every variant). Per kind of action: how many, how many the
// screen did not follow within a second, the time until it followed.
export interface ChaosKind {
  n: number;
  na: number; // nothing of that kind was on the screen
  superseded: number; // a newer tab press came before the second ran out
  missed: number;
  latency: number[];
  content: number[];
}
export interface ChaosResult {
  variant: string;
  round: number;
  flags: string;
  ready: number;
  kinds: Record<string, ChaosKind>;
  stalls: Stalls;
  logLines: number;
  logMs: number;
  fabLines: number;
}
export type StepKind = "auto" | "early" | "touch" | "chaos" | "profile";
export interface PlanStep {
  variant: string;
  round: number;
  kind: StepKind;
  offset?: number;
  tab?: string; // profile step: the tab visited for the first time while the engine profiler runs
}
export interface LabState {
  flags: string; // the variant the next process runs
  plan: PlanStep[];
  next: number; // the step the next process runs (== plan.length: finished)
  results: StepResult[];
  touch: TouchResult[];
  early: EarlyResult[];
  chaos: ChaosResult[];
  startedAt: string;
  ops: number; // operations in the ledger when the test started
  device: string;
  build?: string; // the build that wrote this state: results of another build are never shown as this build's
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
    // A file of an older build: results of the old shape are dropped, the plan's steps are autotest steps.
    const raw = JSON.parse(await file.text()) as LabState;
    // The file survives an update of the application: a state written by another build is dropped, so a result is never taken for this build's.
    if (raw.build !== APP_VERSION) return (mark(`lab state: dropped, written by build ${raw.build ?? "unknown"}`), null);
    const state: LabState = { ...raw, early: raw.early ?? [], chaos: raw.chaos ?? [], touch: raw.touch ?? [], results: (raw.results ?? []).filter((r) => r.eye && r.swipes), plan: (raw.plan ?? []).map((x) => ({ ...x, kind: x.kind ?? "auto" })) };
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
  await file.write(JSON.stringify({ ...state, build: APP_VERSION }));
  mark(`lab state saved: step ${state.next}/${state.plan.length}, results ${state.results.length}, inflight ${state.inflight ? `${state.inflight.phase} ${state.inflight.step}` : "none"}`);
}
export function addLog(state: LabState, text: string): LabState {
  const at = new Date().toTimeString().slice(0, 8);
  return { ...state, log: [...(state.log ?? []), `${at} ${text}`].slice(-40) };
}
export const emptyState = (flags = ""): LabState => ({ flags, plan: [], next: 0, results: [], touch: [], early: [], chaos: [], startedAt: "", ops: 0, device: deviceName() });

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

// Every variant three times in an order that balances drift (round 1 in the list's order, round 2 reversed, round 3 as round 1): the full
// run of the autotest, then the taps in the first second after the start (three delays); or four touch tests, one per variant.
export function makePlan(kind: "full" | "touch" | "chaos" | "profile", runs = 3): PlanStep[] {
  const ids = VARIANTS.map((v) => v.id as string);
  const order = (r: number) => (r % 2 ? ids : [...ids].reverse());
  const plan: PlanStep[] = [];
  if (kind === "profile") {
    // A new process for each: the first visit of the tab, with the engine profiler on (base and nhs; the profile is only for the emulator).
    for (const id of ids.slice(0, 2)) for (const tab of ["categories", "statistics"]) plan.push({ variant: id, round: 1, kind: "profile", tab });
    return plan;
  }
  if (kind === "chaos") {
    for (let r = 1; r <= runs; r++) for (const id of order(r)) plan.push({ variant: id, round: r, kind: "chaos" });
    return plan;
  }
  if (kind === "touch") {
    for (const id of ids) plan.push({ variant: id, round: 1, kind: "touch" });
    return plan;
  }
  for (let r = 1; r <= runs; r++) for (const id of order(r)) plan.push({ variant: id, round: r, kind: "auto" });
  const offsets = [0, 400, 900];
  for (let r = 1; r <= runs; r++) for (const id of order(r)) plan.push({ variant: id, round: r, kind: "early", offset: offsets[(r - 1) % offsets.length] });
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
    const es = state.early.filter((r) => r.variant === v.id);
    if (!rs.length && !es.length) continue;
    out.push(`${v.title} — ${rs.length} runs, median (min–max), ms`);
    if (rs.length) {
      out.push(`  cold start to drawn: ${range(rs.map((r) => r.ready))}`);
      for (const tab of ["categories", "operations", "statistics", "more", "index"]) {
        const t = rs.map((r) => r.tabs[tab]);
        const first = tab !== "index";
        out.push(`  ${first ? "first visit" : "revisit"} ${tab}: shown ${range(nums(t.map((x) => x?.reached)))}, content ${range(nums(t.map((x) => x?.content)))}, JS busy ${range(t.map((x) => x?.stalls.sum ?? 0))}, Add button lines ${range(t.map((x) => x?.fab.lines ?? 0))}, unfinished ${range(nums(t.map((x) => x?.fab.gap)))}`);
      }
      out.push(`  12 quick taps: JS busy ${range(rs.map((r) => r.fast.stalls.sum))}, longest pause ${range(rs.map((r) => r.fast.stalls.max))}, wrong tab at the end ${rs.filter((r) => r.fast.shown !== r.fast.expected).length}/${rs.length}, taps dropped ${rs.reduce((a, r) => a + r.fast.dropped, 0)}`);
      for (const tab of ["operations", "statistics"]) {
        const w = rs.map((r) => r.swipes[tab]).filter((x): x is SwipeResult => !!x);
        if (!w.length) continue;
        out.push(`  swipes ${tab}: calm shown ${range(w.flatMap((x) => x.calm.shown))}, missed ${w.reduce((a, x) => a + x.calm.missed, 0)}/${10 * w.length}, JS busy ${range(w.map((x) => x.calm.stalls.sum))}; quick: pages moved ${range(w.map((x) => x.quick.moved))} of 10, last shown ${range(nums(w.map((x) => x.quick.last)))}, JS busy ${range(w.map((x) => x.quick.stalls.sum))}, longest ${range(w.map((x) => x.quick.stalls.max))}, Add button lines ${range(w.map((x) => x.fabLines))}`);
      }
      for (const tab of ["index", "operations"]) {
        const w = rs.map((r) => r.eye[tab]).filter((x): x is EyeResult => !!x);
        if (!w.length) continue;
        out.push(`  eye ${tab}: drawn after ${range(w.flatMap((x) => x.latency))}, missed ${w.reduce((a, x) => a + x.missed, 0)}/${10 * w.length}, JS busy ${range(w.map((x) => x.stalls.sum))}, longest ${range(w.map((x) => x.stalls.max))}`);
      }
    }
    for (const offset of [0, 400, 900]) {
      const e = es.filter((x) => x.offset === offset);
      if (e.length) out.push(`  tap ${offset} ms after the bar (made ${range(e.map((x) => x.at))}): bar drawn at ${range(e.map((x) => x.bar))}, tab shown ${range(nums(e.map((x) => x.reached)))}, content ${range(nums(e.map((x) => x.content)))}, no tab change ${e.filter((x) => x.reached === null).length}/${e.length}`);
    }
  }
  for (const v of VARIANTS) {
    const cs = state.chaos.filter((c) => c.variant === v.id);
    if (!cs.length) continue;
    out.push("", `Chaos from the first frame, ${v.title} — ${cs.length} runs of 40 s`);
    out.push(`  JS busy ${range(cs.map((c) => c.stalls.sum))} ms, longest pause ${range(cs.map((c) => c.stalls.max))} ms, "[perf]" lines ${range(cs.map((c) => c.logLines))} (≈ ${range(cs.map((c) => c.logMs))} ms), Add button lines ${range(cs.map((c) => c.fabLines))}`);
    for (const kind of ["tab", "swipe", "eye", "sum", "scroll"]) {
      const ks = cs.map((c) => c.kinds[kind]).filter((k): k is ChaosKind => !!k);
      if (!ks.length) continue;
      const n = ks.reduce((a, k) => a + k.n, 0);
      out.push(`  ${kind}: ${n} actions, missed ${ks.reduce((a, k) => a + k.missed, 0)}, superseded ${ks.reduce((a, k) => a + k.superseded, 0)}, not on the screen ${ks.reduce((a, k) => a + k.na, 0)}; shown ${range(ks.flatMap((k) => k.latency))}${kind === "tab" ? `, content ${range(ks.flatMap((k) => k.content))}` : ""}`);
    }
  }
  for (const t of state.touch) {
    out.push("", `Touch, ${variantOf(t.variant).title} (flags in the process: ${t.flags || "none"}), ${t.seconds} s: taps ${t.presses}, dropped as repeats ${t.dropped}, no tab change ${t.lost}, shown ${range(t.reached)} ms, content ${range(t.content)} ms, JS busy ${t.stalls.sum} ms in ${t.stalls.count} pauses (longest ${t.stalls.max}); "[perf]" lines ${t.logLines ?? "?"} ≈ ${t.logMs ?? "?"} ms`);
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
