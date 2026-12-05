// The yellow ring of the Budgets picture as numbers that move smoothly. ui/budget-motion.ts (made from the recording, frame by
// frame) holds the part of the ring that lies in front of the note as up to two runs per frame, written as arcs. Blending those
// strings by number between two frames is what made the stray yellow pieces and the stretched ring: a run that is there in one
// frame and not in the next (or is one frame long) has its end points slid along a chord, not along the circle, and which of the
// two runs comes first changes from frame to frame. Here every frame gives two runs with a start and an end angle, in a fixed
// order, and a run that is absent sits as an empty run at the end where it appears or vanishes, so both angles can be blended
// by number and the points always stay on the circle.
import { RING_FRAMES, RING_FRONT } from "./budget-motion.ts";

const NUMBER = /-?\d+(?:\.\d+)?/g;
const BRIDGE = 12; // degrees: two runs closer than this are one run (the outline of the note has a notch between them)
const BLIP = 40; // degrees: a run this short that stands alone and is not next to a run of the frames around it is a tracing slip

type Run = readonly [number, number]; // start, end angle in degrees, 0 <= start < 360, end >= start

// The runs of one frame as the generator wrote them (two groups of two arcs: 16 numbers each), joined where they touch.
function runsOf(path: string, cx: number, cy: number): Run[] {
  const n = (path.match(NUMBER) ?? []).map(Number);
  const angle = (x: number, y: number) => (((Math.atan2(y - cy, x - cx) * 180) / Math.PI) + 360) % 360;
  const found: Run[] = [];
  for (let k = 0; k < 2; k++) {
    const q = n.slice(k * 16, k * 16 + 16);
    const empty = Math.hypot(q[14]! - q[0]!, q[15]! - q[1]!) < 0.05 && Math.hypot(q[7]! - q[0]!, q[8]! - q[1]!) < 0.05;
    if (empty) continue;
    const a = angle(q[0]!, q[1]!);
    found.push([a, a + ((angle(q[14]!, q[15]!) - a + 360) % 360)]);
  }
  found.sort((p, q) => p[0] - q[0]);
  const joined: Run[] = [];
  for (const run of found) {
    const last = joined[joined.length - 1];
    if (last && run[0] - last[1] <= BRIDGE) joined[joined.length - 1] = [last[0], Math.max(last[1], run[1])];
    else joined.push(run);
  }
  return joined;
}

export interface RingArcs {
  times: number[];
  // per frame: start and end of the first run, start and end of the second run
  rows: number[][];
}

export function ringArcs(): RingArcs {
  const per = RING_FRONT.map((path, i) => runsOf(path, RING_FRAMES[i]![1]!, RING_FRAMES[i]![2]!));
  // A short run standing alone (no run of the frames before and after it overlaps it) is dropped.
  const near = (i: number, run: Run) => [i - 1, i + 1].some((j) => per[j]?.some((o) => o[0] <= run[1] + BRIDGE && run[0] <= o[1] + BRIDGE));
  const clean = per.map((runs, i) => runs.filter((r) => r[1] - r[0] >= BLIP || near(i, r)));
  // The first slot is the longest run of the frame (the main front run), the second one the other run if there is one.
  const slot = (runs: Run[], which: 0 | 1): Run | undefined => {
    const longest = [...runs].sort((p, q) => q[1] - q[0] - (p[1] - p[0]));
    return longest[which];
  };
  const rows = [0, 1].map((which) => {
    const have = clean.map((runs) => slot(runs, which as 0 | 1));
    // An absent run is empty. Next to a present run it sits at the end of that run where it grows out (before it: at its start,
    // after it: at its end); elsewhere it stays at the last end seen, so it never slides while it has no length.
    return have.map((run, i): [number, number] => {
      if (run) return [run[0], run[1]];
      const next = have[i + 1];
      if (next) return [next[0], next[0]];
      const prev = have[i - 1];
      if (prev) return [prev[1], prev[1]];
      let j = i;
      while (j >= 0 && !have[j]) j--;
      if (j >= 0) return [have[j]![1], have[j]![1]];
      const later = have.find((r) => r);
      return later ? [later[0], later[0]] : [270, 270];
    });
  });
  return { times: RING_FRAMES.map((row) => row[0]!), rows: RING_FRAMES.map((_, i) => [...rows[0]![i]!, ...rows[1]![i]!]) };
}
