// The Lab page of the speed-check lab application (More → "Lab: speed check", or monivralab:///lab): the variant, the test ledger,
// the autotest, the touch test and the result, which is shared as a file.
import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { Stack, useLocalSearchParams } from "expo-router";
import { Button, Screen } from "../ui/kit.tsx";
import { APP_VERSION } from "../application/store.ts";
import { appStore, usePalette } from "../ui/app-context.tsx";
import { shareTextFile } from "../platform/files.ts";
import { demoLedger } from "../platform/lab-data.ts";
import { labExitReasons, labRestart } from "../platform/native.ts";
import { currentFlags, deviceName, emptyState, loadState, running, saveState, summarize, VARIANTS, type LabState } from "../platform/lab.ts";
import { lab } from "../platform/lab-flags.ts";
import { startAutotest, startTouchTest } from "./lab-runner.tsx";

export function LabScreen() {
  const p = usePalette();
  const [state, setState] = useState<LabState | null>(null);
  const [message, setMessage] = useState("");
  const reload = useCallback(() => void loadState().then((s) => setState(s ?? emptyState())), []);
  useEffect(reload, [reload]);
  // The emulator check starts the test by a link: monivralab:///lab?auto=1&fill=100&runs=1 (fills the ledger first when fill is given; runs = rounds per variant, 3 by default).
  const params = useLocalSearchParams<{ auto?: string; fill?: string; runs?: string; plan?: string }>();
  const started = useRef(false);
  const ledger = appStore().getState();
  const ops = ledger.status === "ready" ? ledger.data.ops.length : 0;
  const flags = currentFlags(state);
  const here = Object.entries(lab).filter(([, on]) => on).map(([name]) => name).join(",") || "none";

  const fill = (count: number) => {
    setMessage(`Filling: ${count} operations…`);
    // Drawn first, then the (blocking) import: the message is on the screen while it runs.
    setTimeout(() => {
      try {
        const counts = appStore().importDataFile(demoLedger(count));
        setMessage(`Ledger: ${counts.ops} operations`);
      } catch (error) {
        setMessage(`Could not fill: ${String(error)}`);
      }
    }, 50);
  };
  const choose = async (id: string, variantFlags: string) => {
    await saveState({ ...(state ?? emptyState()), flags: variantFlags, plan: [], next: 0, note: undefined });
    setMessage(`Variant ${id}: restarting…`);
    if (!labRestart()) setMessage("It could not restart itself: close the application in the list of recent apps and open it again.");
  };
  const auto = async (kind: "full" | "touch" | "chaos" | "profile" = "full", runs = 3) => {
    setMessage("Autotest: restarting…");
    if (!(await startAutotest(kind, runs))) setMessage("It could not restart itself: close the application in the list of recent apps and open it again, the test starts then.");
  };
  const share = async () => {
    if (!state) return;
    const text = JSON.stringify({ device: deviceName(), build: APP_VERSION, summary: summarize(state), state }, null, 1);
    await shareTextFile("monivra-lab-result.json", text);
  };
  useEffect(() => {
    if (params.auto !== "1" || started.current) return;
    started.current = true;
    const count = Number(params.fill ?? "");
    if (count > 0) {
      appStore().importDataFile(demoLedger(count));
    }
    setTimeout(() => void auto(params.plan === "chaos" ? "chaos" : params.plan === "profile" ? "profile" : params.plan === "touch" ? "touch" : "full", Number(params.runs) || 3), 500);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.auto]);
  const clear = async () => {
    await saveState({ ...emptyState(flags), flags });
    reload();
  };

  const text = { color: p.ink, fontSize: 15, lineHeight: 21 };
  return (
    <>
      <Stack.Screen options={{ title: "Lab: speed check" }} />
      <Screen>
        <View style={{ gap: 14, paddingBottom: 30 }}>
          <Text style={text}>{`Build: ${APP_VERSION}\nVariant in this process: ${here}\nOperations in the ledger: ${ops}\n${deviceName()}`}</Text>
          {message ? <Text style={{ ...text, color: p.accentInk }}>{message}</Text> : null}
          {state?.note ? <Text style={{ ...text, color: p.negative }}>{state.note}</Text> : null}
          {running(state) && state ? <Text style={text}>{`The autotest stopped at step ${state.next + 1} of ${state.plan.length}.`}</Text> : null}

          <Text style={{ ...text, fontWeight: "600" }}>1. The test ledger (replaces all data in this application)</Text>
          <Button label="Empty" kind="outline" onPress={() => fill(0)} />
          <Button label="100 operations" kind="outline" onPress={() => fill(100)} />
          <Button label="1000 operations" kind="outline" onPress={() => fill(1000)} />

          <Text style={{ ...text, fontWeight: "600" }}>2. Autotest (about 15 minutes, restarts the application 18 times; do not touch the screen): cold start, first visits, quick taps, swipes of the periods, the eye, taps right after the start</Text>
          <Button label="Start the autotest" onPress={() => void auto()} />

          <Text style={{ ...text, fontWeight: "600" }}>3. Chaos from the first frame: 40 s of random taps, swipes, the eye, the expenses/income switch and scrolling right after the start, 3 runs of each of the 3 variants (about 10 minutes; do not touch the screen)</Text>
          <Button label="Chaos test (3 variants)" onPress={() => void auto("chaos")} />

          <Text style={{ ...text, fontWeight: "600" }}>4. Touch tests: switch the tabs and swipe the periods by hand for 40 seconds, as usual</Text>
          <Button label="Touch tests of all variants (3 × 40 s)" onPress={() => void auto("touch")} />
          {VARIANTS.map((v) => (
            <Button key={v.id} label={`${flags === v.flags ? "✓ " : ""}${v.title}`} kind="outline" onPress={() => void choose(v.id, v.flags)} />
          ))}
          <Button label="Touch test of the variant in this process (40 s)" onPress={() => void startTouchTest(40)} />

          {state?.log?.length ? <Text selectable style={{ ...text, fontSize: 12, lineHeight: 17 }}>{`Journal\n${state.log.join("\n")}`}</Text> : null}
          {labExitReasons() ? <Text selectable style={{ ...text, fontSize: 12, lineHeight: 17 }}>{`How the last processes ended (the system's word)\n${labExitReasons()}`}</Text> : null}

          <Text style={{ ...text, fontWeight: "600" }}>Result</Text>
          <Text selectable style={{ ...text, fontSize: 13, lineHeight: 18 }}>{state && (state.results.length || state.touch.length) ? summarize(state) : "No result yet."}</Text>
          <Button label="Share the result" onPress={() => void share()} disabled={!state || !(state.results.length || state.touch.length)} />
          <Button label="Clear the results" kind="text" onPress={() => void clear()} />
        </View>
      </Screen>
    </>
  );
}
