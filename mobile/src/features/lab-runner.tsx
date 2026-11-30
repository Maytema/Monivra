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
import { now } from "../platform/perf.ts";
import { labExitReasons, labProcessAge, labRestart } from "../platform/native.ts";
import { Pressable } from "../ui/pressable.tsx";
import { appStore } from "../ui/app-context.tsx";
import {
  addLog, bundleAge, currentFlags, deviceName, emptyState, firstAfter, getBarAt, labCall, linesSince, loadState, makePlan, mark, pathOf, running, saveState, stallsIn, tabPress, VARIANTS,
  type EarlyResult, type EyeResult, type LabState, type Line, type PlanStep, type StepResult, type SwipeResult, type TabResult, type TouchResult,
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

async function runStep(state: LabState): Promise<void> {
  const step = state.plan[state.next];
  if (!step) return;
  // (An early-tap step saves nothing first: the write would delay the tap it measures.)
  if (step.kind !== "early") await saveState({ ...state, inflight: { step: state.next, phase: "step", at: new Date().toISOString() } });
  mark(`autotest step ${state.next + 1}/${state.plan.length} ${step.variant} ${step.kind}${step.kind === "early" ? ` ${step.offset}` : ""} round ${step.round}`);
  if (step.kind === "early") return runEarly(state, step);
  if (step.kind === "touch") return runTouchStep();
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
  touchRun = { t0: now(), seconds };
  changed();
}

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
  return { variant, seconds, presses: presses.length, dropped: list.filter((l) => l.text.startsWith("tab press dropped")).length, lost, reached, content, stalls: stallsIn(list, t0, t1) };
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
      const flags = currentFlags(state);
      const variant = VARIANTS.find((v) => v.flags === flags)?.id ?? "base";
      const result = readTouch(linesSince(run.t0), variant, run.seconds, run.t0, t1);
      touchRun = null;
      changed();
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
export async function startAutotest(kind: "full" | "touch" = "full", runs = 3): Promise<boolean> {
  const store = appStore().getState();
  const ops = store.status === "ready" ? store.data.ops.length : 0;
  const old = await loadState();
  const state = addLog({ flags: old?.flags ?? "", plan: makePlan(kind, runs), next: 0, results: kind === "full" ? [] : old?.results ?? [], touch: kind === "touch" ? [] : old?.touch ?? [], early: kind === "full" ? [] : old?.early ?? [], startedAt: new Date().toISOString(), ops, device: deviceName(), inflight: { step: 0, phase: "restarting", at: new Date().toISOString() } }, kind === "full" ? "autotest started" : "touch tests started");
  await saveState(state);
  return labRestart();
}
