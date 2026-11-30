// Speed-check lab application only: the test that runs inside the phone. It is mounted in the root (app/_layout.tsx) so it
// goes on while any page is open. Two kinds of test:
//  - the autotest: every step of the plan is a new process (a real cold start, with the variant of the step); the step waits for
//    the application to be drawn, presses the five tabs one after another by the tab bar's own press function, then twelve
//    quick presses 200 ms apart; the numbers come from the "[perf]" lines (platform/lab.ts) and the step is saved
//    before the next process is started;
//  - the touch test: the person taps the tabs by hand for a while; the presses, the screens that came and the presses
//    that brought nothing are counted from the same lines.
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { router, usePathname } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { now, toggleProfile } from "../platform/perf.ts";
import { labExitReasons, labProcessAge, labRestart } from "../platform/native.ts";
import { Pressable } from "../ui/pressable.tsx";
import { appStore } from "../ui/app-context.tsx";
import { activeVariant } from "../platform/lab-flags.ts";
import {
  addLog, bundleAge, setQuiet, deviceName, emptyState, firstAfter, getBarAt, labCall, linesSince, loadState, logCost, makePlan, mark, pathOf, running, saveState, stallsIn, tabPress,
  type ChaosKind, type ChaosResult, type EarlyResult, type EyeResult, type LabState, type Line, type PlanStep, type StepResult, type SwipeResult, type TabResult, type TouchResult,
} from "../platform/lab.ts";

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const FIRST = ["categories", "operations", "statistics", "more", "index"];
const MIX = ["operations", "statistics", "index", "categories", "more", "statistics", "operations", "categories", "index", "statistics", "more", "operations"];

// Wait for a tab's screen to come after a press and read what it did.
async function visit(tab: string): Promise<TabResult> {
  const t0 = now();
  tabPress[tab]?.();
  await sleep(2500);
  const t1 = now();
  const ls = linesSince(t0);
  const fabs = ls.filter((l) => l.text.startsWith("fab "));
  const shown = fabs.find((l) => l.text.startsWith("fab collapsed"));
  const measured = fabs.find((l) => l.text.startsWith("fab measured"));
  return {
    reached: firstAfter(ls, t0, t1, new RegExp(`^path ${pathOf(tab)}$`)),
    content: firstAfter(ls, t0, t1, /^deck content mounted/),
    current: firstAfter(ls, t0, t1, /^slot committed page \d+ current/),
    stalls: stallsIn(ls, t0, t1),
    fab: { lines: fabs.length, gap: shown && measured ? Math.max(0, Math.round(measured.t - shown.t)) : null },
  };
}

// Ten calm swipes back (700 ms apart, each waited for), then ten quick ones forward (150 ms apart); the deck in front is the one swiped.
async function swipeDeck(): Promise<SwipeResult> {
  const shownMs: number[] = [];
  let missed = 0;
  const c0 = now();
  for (let i = 0; i < 10; i++) {
    const t0 = now();
    if (!labCall("deck", -1)) missed += 1;
    await sleep(700);
    const t1 = now();
    const ms = firstAfter(linesSince(t0), t0, t1, /^deck page /);
    if (ms === null) missed += 1;
    else shownMs.push(ms);
  }
  const c1 = now();
  const q0 = now();
  for (let i = 0; i < 10; i++) {
    labCall("deck", 1);
    await sleep(150);
  }
  const lastCall = now();
  await sleep(2500);
  const q1 = now();
  const ql = linesSince(q0);
  const moved = ql.filter((l) => l.t <= q1 && l.text.startsWith("deck moved ")).reduce((a, l) => a + Number(l.text.slice(11)), 0);
  const lastPage = [...ql].reverse().find((l) => l.text.startsWith("deck page "));
  const cl = linesSince(c0);
  return {
    calm: { shown: shownMs, missed, stalls: stallsIn(cl, c0, c1) },
    quick: { moved, expected: 10, last: lastPage ? Math.round(lastPage.t - lastCall) : null, stalls: stallsIn(ql, q0, q1) },
    fabLines: cl.filter((l) => l.text.startsWith("fab ")).length,
  };
}

// Ten taps of the eye, 400 ms apart.
async function tapEye(): Promise<EyeResult> {
  const latency: number[] = [];
  let missed = 0;
  const e0 = now();
  for (let i = 0; i < 10; i++) {
    const t0 = now();
    labCall("eye");
    await sleep(400);
    const ms = firstAfter(linesSince(t0), t0, now(), /^eye hidden /);
    if (ms === null) missed += 1;
    else latency.push(ms);
  }
  return { latency, missed, stalls: stallsIn(linesSince(e0), e0, now()) };
}

// A step done: saved, and the next process asked for (or the plan finished).
async function advance(state: LabState, done: string): Promise<void> {
  let next = addLog({ ...state, next: state.next + 1, note: undefined, inflight: undefined }, done);
  if (next.next < next.plan.length) {
    // Written before the process is asked to end: a process that finds this (older than a few seconds) knows the restart did not bring the next one up.
    next = { ...next, inflight: { step: next.next, phase: "restarting", at: new Date().toISOString() } };
    await saveState(next);
    await sleep(1000);
    const asked = labRestart();
    // The other process ends this one: nothing below runs when it works. Still here after a while = it did not.
    if (asked) await sleep(8000);
    await saveState(addLog({ ...next, inflight: undefined, note: "The application could not restart itself. Close it in the list of recent apps and open it again: the test goes on from the next step." }, asked ? "restart: asked for, but this process was still alive 8 s later" : "restart: the system did not accept the request"));
  } else {
    await saveState(next);
    mark("autotest done");
  }
  router.navigate("/lab");
}

async function runAuto(state: LabState, step: PlanStep): Promise<void> {
  const ready = await new Promise<number>((resolve) => requestAnimationFrame(() => resolve(labProcessAge())));
  await sleep(3000);
  const tabs: Record<string, TabResult> = {};
  for (const tab of FIRST) tabs[tab] = await visit(tab);
  const t0 = now();
  for (const tab of MIX) {
    tabPress[tab]?.();
    await sleep(200);
  }
  await sleep(3000);
  const t1 = now();
  const ls = linesSince(t0);
  const shown = [...ls].reverse().find((l) => l.text.startsWith("path "))?.text.slice(5) ?? "";
  const fast = { stalls: stallsIn(ls, t0, t1), shown, expected: pathOf(MIX[MIX.length - 1] ?? ""), dropped: ls.filter((l) => l.text.startsWith("tab press dropped")).length };
  // The decks and the eyes, on tabs already seen.
  const swipes: Record<string, SwipeResult> = {};
  const eye: Record<string, EyeResult> = {};
  for (const tab of ["operations", "statistics"]) {
    await visit(tab);
    swipes[tab] = await swipeDeck();
  }
  for (const tab of ["index", "operations"]) {
    await visit(tab);
    eye[tab] = await tapEye();
  }
  const result: StepResult = { variant: step.variant, round: step.round, ready: Math.round(ready), bundle: Math.round(bundleAge), tabs, fast, swipes, eye };
  await advance({ ...state, results: [...state.results, result] }, `step ${state.next + 1}/${state.plan.length} (${step.variant}, autotest) done`);
}

// The first tap on a tab at a chosen moment after the bar was drawn (nothing is waited for before it).
async function runEarly(state: LabState, step: PlanStep): Promise<void> {
  while (!getBarAt()) await sleep(5);
  const bar = getBarAt();
  const offset = step.offset ?? 0;
  const wait = bar + offset - now();
  if (wait > 0) await sleep(wait);
  const t0 = now();
  tabPress.categories?.();
  await sleep(3000);
  const t1 = now();
  const ls = linesSince(t0);
  const result: EarlyResult = {
    variant: step.variant,
    offset,
    bar: Math.round(bar - (now() - labProcessAge())),
    at: Math.round(t0 - bar),
    reached: firstAfter(ls, t0, t1, /^path \/categories$/),
    content: firstAfter(ls, t0, t1, /^deck content mounted/),
    stalls: stallsIn(ls, t0, t1),
  };
  await advance({ ...state, early: [...state.early, result] }, `step ${state.next + 1}/${state.plan.length} (${step.variant}, tap ${offset} ms after the bar) done`);
}

// ---- Chaos from the first frame ---------------------------------------------------------------------------------------------------------
// 40 s of random actions at the pace of a hurried person (100–400 ms apart), from the moment the application is drawn, with no calm walk round the
// tabs before: tab presses in any order, swipes of the period, the eye, the switch between expenses and income, a vertical scroll. The
// random numbers are drawn from a fixed seed, the same count for every action, and what an action is depends on the tab it was aimed at (not
// on the tab reached), so every variant gets the same actions.
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
interface Done {
  kind: string;
  t: number;
  dir?: number;
  tab?: string;
  na: boolean;
}

// The first visit of one tab in a fresh process, with the engine's sampling profiler on (speed-check build): where the JavaScript time of the first
// visit goes. The profile is written to the log in pieces after the visit (scripts/perf-profile.py folds it by function); nothing is measured meanwhile.
async function runProfile(state: LabState, step: PlanStep): Promise<void> {
  while (!getBarAt()) await sleep(5);
  await sleep(3000);
  const tab = step.tab ?? "categories";
  await toggleProfile();
  const t0 = now();
  tabPress[tab]?.();
  await sleep(3500);
  const st = stallsIn(linesSince(t0), t0, now());
  mark(`profile first visit ${tab} ${step.variant}: stalls ${st.count}, sum ${st.sum} ms, longest ${st.max} ms`);
  await toggleProfile();
  await advance(state, `step ${state.next + 1}/${state.plan.length} (${step.variant}, profile ${tab}) done`);
}

async function runChaos(state: LabState, step: PlanStep): Promise<void> {
  const ready = await new Promise<number>((resolve) => requestAnimationFrame(() => resolve(labProcessAge())));
  const random = seeded(20261201);
  const tabs = ["index", "categories", "operations", "statistics", "more"];
  let aimed = "index";
  const done: Done[] = [];
  setQuiet(true);
  const t0 = now();
  while (now() - t0 < 40000) {
    const r1 = random();
    const r2 = random();
    const r3 = random();
    const at = now();
    const deck = aimed === "operations" || aimed === "statistics";
    let kind = "tab";
    if (r1 < 0.4) kind = "tab";
    else if (deck && r1 < 0.7) kind = "swipe";
    else if (aimed === "statistics" && r1 < 0.8) kind = "sum";
    else if (aimed === "operations" && r1 < 0.8) kind = "scroll";
    else if ((aimed === "index" || aimed === "operations") && r1 < 0.9) kind = "eye";
    if (kind === "tab") {
      const others = tabs.filter((x) => x !== aimed);
      const tab = others[Math.floor(r3 * others.length)] ?? "index";
      tabPress[tab]?.();
      aimed = tab;
      done.push({ kind, t: at, tab, na: false });
    } else if (kind === "swipe") {
      const dir = r3 < 0.5 ? -1 : 1;
      done.push({ kind, t: at, dir, na: !labCall("deck", dir) });
    }
    else if (kind === "eye") done.push({ kind, t: at, na: !labCall("eye") });
    else if (kind === "sum") done.push({ kind, t: at, na: !labCall("sum") });
    else done.push({ kind, t: at, na: !labCall("scroll", Math.round(r3 * 1500), true) });
    await sleep(100 + Math.round(r2 * 300));
  }
  const t1 = now();
  await sleep(1500);
  const ls = linesSince(t0);
  const kinds: Record<string, ChaosKind> = {};
  const expected: Record<string, RegExp> = { swipe: /^deck page /, eye: /^eye hidden /, sum: /^sum content /, scroll: /^list scroll / };
  done.forEach((a, i) => {
    const k = (kinds[a.kind] ??= { n: 0, na: 0, superseded: 0, missed: 0, latency: [], content: [] });
    k.n += 1;
    if (a.na) {
      k.na += 1;
      return;
    }
    const end = a.t + 1000;
    if (a.kind === "tab") {
      const nextTab = done.slice(i + 1).find((b) => b.kind === "tab");
      const limit = Math.min(end, nextTab?.t ?? Number.POSITIVE_INFINITY);
      const hit = firstAfter(ls, a.t, limit, new RegExp(`^path ${pathOf(a.tab ?? "")}$`));
      if (hit !== null) {
        k.latency.push(hit);
        const c = firstAfter(ls, a.t, end, /^deck content mounted/);
        if (c !== null) k.content.push(c);
      } else if (nextTab && nextTab.t < end) k.superseded += 1;
      else k.missed += 1;
      return;
    }
    if (a.kind === "swipe") {
      // Swipes close together (under 0.8 s apart, no tab press between) are one move for the deck: it adds them up (a left and a right swipe
      // while the slide runs cancel out and the page does not change, so no "deck page" line is due). A run is judged once, at its first swipe:
      // due when the sum is not 0 and the next swipes are not in the way; the others of the run are `superseded`.
      const before = done.slice(0, i).reverse().find((b) => b.kind === "swipe" || b.kind === "tab");
      if (before && before.kind === "swipe" && !before.na && a.t - before.t < 800) {
        k.superseded += 1;
        return;
      }
      let sum = a.dir ?? 0;
      let last = a.t;
      for (let j = i + 1; j < done.length; j++) {
        const b = done[j]!;
        if (b.kind === "tab") break;
        if (b.kind !== "swipe" || b.na) continue;
        if (b.t - last >= 800) break;
        sum += b.dir ?? 0;
        last = b.t;
      }
      if (sum === 0) {
        k.superseded += 1;
        return;
      }
      const hit = firstAfter(ls, a.t, last + 1000, expected.swipe!);
      if (hit === null) k.missed += 1;
      else k.latency.push(hit);
      return;
    }
    const hit = firstAfter(ls, a.t, end, expected[a.kind] ?? /^$/);
    if (hit === null) k.missed += 1;
    else k.latency.push(hit);
  });
  const logLines = ls.length;
  // (Quiet: the lines were kept in memory only; the cost measured now is that of keeping a line.)
  const cost = logCost();
  setQuiet(false);
  const result: ChaosResult = {
    variant: step.variant,
    round: step.round,
    flags: activeVariant().flags,
    ready: Math.round(ready),
    kinds,
    stalls: stallsIn(ls, t0, t1),
    logLines,
    logMs: Math.round(logLines * cost.wrapped),
    fabLines: ls.filter((l) => l.text.startsWith("fab ")).length,
  };
  mark(`chaos titles hidden ${linesSince(t0).filter((l) => l.text.startsWith("title hidden")).length} times`);
  mark(`chaos result ${activeVariant().id} actions ${done.length} line cost ${cost.wrapped} ms (plain ${cost.raw} ms)`);
  await advance({ ...state, chaos: [...state.chaos, result] }, `step ${state.next + 1}/${state.plan.length} (${step.variant}, chaos) done`);
}

async function runStep(state: LabState): Promise<void> {
  const step = state.plan[state.next];
  if (!step) return;
  // (An early-tap or chaos step saves nothing first: the write would delay what it measures.)
  if (step.kind === "auto" || step.kind === "touch") await saveState({ ...state, inflight: { step: state.next, phase: "step", at: new Date().toISOString() } });
  mark(`autotest step ${state.next + 1}/${state.plan.length} ${step.variant} ${step.kind}${step.kind === "early" ? ` ${step.offset}` : ""} round ${step.round}`);
  if (step.kind === "early") return runEarly(state, step);
  if (step.kind === "touch") return runTouchStep();
  if (step.kind === "chaos") return runChaos(state, step);
  if (step.kind === "profile") return runProfile(state, step);
  return runAuto(state, step);
}

// ---- The touch test -------------------------------------------------------------------------------------------------------------------
interface TouchRun {
  t0: number;
  seconds: number;
}
let touchRun: TouchRun | null = null;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());
export const touching = (): boolean => !!touchRun;

// A touch step of a plan: a few seconds to get ready, then the test; its end moves the plan on (TouchBanner).
let readyUntil = 0;
async function runTouchStep(): Promise<void> {
  try {
    router.dismissAll();
  } catch {
    // already at the root
  }
  readyUntil = now() + 5000;
  changed();
  setQuiet(true);
  touchCost = logCost().wrapped;
  await sleep(5000);
  readyUntil = 0;
  await startTouchTest(40);
}

export async function startTouchTest(seconds = 40): Promise<void> {
  try {
    router.dismissAll();
  } catch {
    // already at the root
  }
  setQuiet(true);
  touchRun = { t0: now(), seconds };
  changed();
}

let touchCost = 0;
function readTouch(list: Line[], variant: string, seconds: number, t0: number, t1: number): TouchResult {
  const presses = list.filter((l) => /^tab press \w+$/.test(l.text));
  const paths = list.filter((l) => l.text.startsWith("path "));
  const reached: number[] = [];
  const content: number[] = [];
  let lost = 0;
  presses.forEach((press, i) => {
    const tab = press.text.slice(10);
    const end = Math.min(presses[i + 1]?.t ?? Number.POSITIVE_INFINITY, press.t + 3000);
    const hit = paths.find((l) => l.t >= press.t && l.t <= end && l.text === `path ${pathOf(tab)}`);
    if (hit) reached.push(Math.round(hit.t - press.t));
    else if (!presses[i + 1] || presses[i + 1]!.t - press.t > 3000) lost += 1;
    const c = list.find((l) => l.t >= press.t && l.t <= end && l.text.startsWith("deck content mounted"));
    if (c) content.push(Math.round(c.t - press.t));
  });
  return { variant, seconds, presses: presses.length, dropped: list.filter((l) => l.text.startsWith("tab press dropped")).length, lost, reached, content, stalls: stallsIn(list, t0, t1), flags: activeVariant().flags, logLines: list.length, logMs: Math.round(list.length * touchCost) };
}

// The countdown above the tabs while the touch test runs; it takes no touches.
function TouchBanner() {
  const insets = useSafeAreaInsets();
  const [, tick] = useState(0);
  useEffect(() => {
    const update = () => tick((n) => n + 1);
    listeners.add(update);
    const timer = setInterval(update, 500);
    return () => {
      listeners.delete(update);
      clearInterval(timer);
    };
  }, []);
  const run = touchRun;
  useEffect(() => {
    if (!run) return;
    const left = run.t0 + run.seconds * 1000 - now();
    const done = setTimeout(async () => {
      const t1 = now();
      const state = (await loadState()) ?? emptyState();
      // The variant that is really running (the flags that are on), not the one the file says.
      const variant = activeVariant().id;
      if (!touchCost) touchCost = logCost().wrapped;
      const result = readTouch(linesSince(run.t0), variant, run.seconds, run.t0, t1);
      setQuiet(false);
      touchRun = null;
      changed();
      mark(`touch result ${variant} taps ${result.presses} lines ${result.logLines} line cost ${touchCost} ms`);
      const step = state.plan[state.next];
      if (running(state) && step?.kind === "touch") await advance({ ...state, touch: [...state.touch, result] }, `step ${state.next + 1}/${state.plan.length} (${step.variant}, touch test) done`);
      else {
        await saveState({ ...state, touch: [...state.touch, result] });
        router.navigate("/lab");
      }
    }, Math.max(0, left));
    return () => clearTimeout(done);
  }, [run]);
  if (!run && readyUntil > now()) {
    return (
      <View pointerEvents="none" style={{ position: "absolute", top: insets.top + 6, alignSelf: "center", backgroundColor: "#000000cc", borderRadius: 12, paddingHorizontal: 12, paddingVertical: 6 }}>
        <Text style={{ color: "#ffffff", fontSize: 14 }}>{`Touch test: tap the tabs and scroll as you usually do, from ${Math.ceil((readyUntil - now()) / 1000)} s on`}</Text>
      </View>
    );
  }
  if (!run) return null;
  const left = Math.max(0, Math.round((run.t0 + run.seconds * 1000 - now()) / 1000));
  const taps = linesSince(run.t0).filter((l) => /^tab press \w+$/.test(l.text)).length;
  return (
    <View pointerEvents="none" style={{ position: "absolute", top: insets.top + 6, alignSelf: "center", backgroundColor: "#000000cc", borderRadius: 12, paddingHorizontal: 12, paddingVertical: 6 }}>
      <Text style={{ color: "#ffffff", fontSize: 14 }}>{`Touch test: ${left} s left, taps ${taps}`}</Text>
    </View>
  );
}

// A step of the plan shows a bar with the progress and a way to stop.
function StepBar({ state, stop, notice }: { state: LabState; stop: () => void; notice: string }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ position: "absolute", bottom: insets.bottom + 90, left: 12, right: 12, backgroundColor: "#000000cc", borderRadius: 12, padding: 10, flexDirection: "row", alignItems: "center", gap: 10 }}>
      <Text style={{ color: "#ffffff", fontSize: 14, flex: 1 }}>{`${state.plan[state.next]?.kind === "touch" ? "Touch tests" : "Autotest"}: step ${state.next + 1} of ${state.plan.length} (${state.plan[state.next]?.variant}). ${notice ? `${notice}. ` : ""}${state.plan[state.next]?.kind === "touch" ? "" : "Do not touch the screen."}`}</Text>
      <Pressable accessibilityRole="button" onPress={stop}>
        <Text style={{ color: "#ffd24a", fontSize: 15, fontWeight: "600" }}>Stop</Text>
      </Pressable>
    </View>
  );
}

export function LabRunner() {
  const path = usePathname();
  const [active, setActive] = useState<LabState | null>(null);
  const [notice, setNotice] = useState("");
  useEffect(() => mark(`path ${path}`), [path]);
  useEffect(() => {
    void (async () => {
      let state = await loadState();
      if (!state || !running(state)) return;
      // What the last process left behind.
      const left = state.inflight;
      if (left) {
        const waited = Math.round((Date.now() - Date.parse(left.at)) / 1000);
        if (left.phase === "restarting" && waited < 25) state = { ...state, inflight: undefined };
        else {
          const reasons = labExitReasons();
          const why = left.phase === "restarting" ? `step ${left.step + 1} did not start by itself (the restart was asked for ${waited} s ago, the application was opened by hand)` : `step ${left.step + 1} was cut off: the process ended before the step was finished`;
          const tries = { ...(state.tries ?? {}), [left.step]: (state.tries?.[left.step] ?? 0) + (left.phase === "step" ? 1 : 0) };
          state = addLog({ ...state, inflight: undefined, tries }, `${why}${reasons ? `; the system says:\n${reasons}` : ""}`);
          if ((tries[left.step] ?? 0) >= 2) {
            state = addLog({ ...state, next: left.step + 1 }, `step ${left.step + 1} skipped after two cut-offs`);
            if (!running(state)) {
              await saveState(state);
              router.navigate("/lab");
              return;
            }
          }
          setNotice(`Step ${left.step + 1} was interrupted: going on`);
        }
        await saveState(state);
      }
      setActive(state);
      try {
        await runStep(state);
      } catch (error) {
        const latest = (await loadState()) ?? state;
        await saveState(addLog({ ...latest, inflight: undefined }, `the step failed: ${error instanceof Error ? `${error.message}\n${error.stack ?? ""}` : String(error)}`));
        router.navigate("/lab");
      }
      setActive(null);
    })();
  }, []);
  const stop = () => {
    void (async () => {
      const state = await loadState();
      if (state) await saveState(addLog({ ...state, next: state.plan.length, inflight: undefined }, "stopped by the person"));
      router.navigate("/lab");
    })();
  };
  return (
    <>
      {active ? <StepBar state={active} stop={stop} notice={notice} /> : null}
      <TouchBanner />
    </>
  );
}

// The plan the Lab page starts: the ledger's size is noted, the plan is saved, the process is replaced (the first step runs in the new one).
export async function startAutotest(kind: "full" | "touch" | "chaos" | "profile" = "full", runs = 3): Promise<boolean> {
  const store = appStore().getState();
  const ops = store.status === "ready" ? store.data.ops.length : 0;
  const old = await loadState();
  const state = addLog({ flags: old?.flags ?? "", plan: makePlan(kind, runs), next: 0, results: kind === "full" ? [] : old?.results ?? [], touch: kind === "touch" ? [] : old?.touch ?? [], early: kind === "full" ? [] : old?.early ?? [], chaos: kind === "chaos" ? [] : old?.chaos ?? [], startedAt: new Date().toISOString(), ops, device: deviceName(), inflight: { step: 0, phase: "restarting", at: new Date().toISOString() } }, kind === "full" ? "autotest started" : kind === "chaos" ? "chaos tests started" : kind === "profile" ? "profile started" : "touch tests started");
  await saveState(state);
  return labRestart();
}
