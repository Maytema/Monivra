// Speed-check lab only: the variant that is compared inside one build. The emulator script starts the application with
// `monivra:///?lab=far` (the flag is read from the start link before anything is drawn) and the variant is on for the whole run.
import { Linking } from "react-native";
import { currentFlags, LAB_BUILD, loadState, VARIANTS } from "./lab.ts";

export const lab = { stagger: false, noheight: false, transition: false, stable: false, ringref: false, noicon: false, bare: false, iconfont: false, fabsync: false };

export async function readLabFlags(): Promise<void> {
  try {
    // The lab application takes its variant from the saved plan; the emulator scripts pass it in the start link.
    let flags = "";
    if (LAB_BUILD) flags = currentFlags(await loadState());
    else {
      const url = await Linking.getInitialURL();
      flags = (url ? /[?&]lab=([a-z,]*)/.exec(url) : null)?.[1] ?? "";
    }
    for (const name of flags.split(",")) if (name in lab) (lab as Record<string, boolean>)[name] = true;
  } catch {
    // no start link: the flag stays off
  }
  console.log(`[perf] lab flags: ${Object.entries(lab).filter(([, on]) => on).map(([name]) => name).join(",") || "none"}`);
}

// The variant that is really running in this process: the flags that are on, not a label kept in a file.
export function activeVariant(): { id: string; flags: string } {
  const on = Object.entries(lab).filter(([, v]) => v).map(([k]) => k).sort().join(",");
  const found = VARIANTS.find((v) => v.flags.split(",").filter(Boolean).sort().join(",") === on);
  return { id: found?.id ?? `other(${on})`, flags: on };
}
