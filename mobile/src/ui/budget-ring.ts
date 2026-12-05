// The yellow ring of the Budgets picture as numbers that move smoothly. ui/budget-motion.ts (made from the recording, frame by
// frame) holds the part of the ring that lies in front of the note as up to two runs per frame, written as arcs. Blending those
// strings by number between two frames is what made the stray yellow pieces and the stretched ring: a run that is there in one
// frame and not in the next (or is one frame long) has its end points slid along a chord, not along the circle, and which of the
// two runs comes first changes from frame to frame. Here every frame gives two runs with a start and an end angle, in a fixed
// order, and a run that is absent sits as an empty run at the end where it appears or vanishes, so both angles can be blended
// by number and the points always stay on the circle.
import { NOTE_STROKE, NOTE_TIMES, RING_FRAMES } from "./budget-motion.ts";

const NUMBER = /-?\d+(?:\.\d+)?/g;
const BRIDGE = 12; // degrees: two runs closer than this are one run
const BLIP = 50; // degrees: a run this short that stands alone and is not next to a run of the frames around it is a slip
const HW = NOTE_STROKE / 2;
const BEHIND_SPAN = 90; // a run on the note whose middle lies this many degrees from 270 on (clockwise) is behind the note
const STEP = 0.5; // degrees between the samples of the ring's circle

type Run = readonly [number, number]; // start, end angle in degrees, 0 <= start < 360, end >= start
type V = [number, number];

// Signed distance (positive inside) from a point to a closed polygon.
function insideBy(poly: V[], x: number, y: number): number {
  let near = Infinity;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[j]!, b = poly[i]!;
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const f = Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    near = Math.min(near, Math.hypot(x - a[0] - dx * f, y - a[1] - dy * f));
  }
  return inside ? near : -near;
}

// The runs of the ring's circle that lie in front of the note, found from the note's own outline in that frame (the rule of
// scripts/gen-budget-motion.py, ring_split_own): the circle on the note (inside its outline or within half the stroke of it) is cut
// into runs; a run whose middle is in the upper right is behind the note, every other run is in front; each front run is widened by
// the ring's half width plus the note's half stroke (never more than half the gap to the next run), so the flat end of the run does
// not leave a wedge where the note's edge crosses the ring at a slant.
function frontRuns(poly: V[], cx: number, cy: number, r: number, thick: number): Run[] {
  const n = Math.round(360 / STEP);
  const inside = Array.from({ length: n }, (_, k) => {
    const a = (k * STEP * Math.PI) / 180;
    return insideBy(poly, cx + r * Math.cos(a), cy + r * Math.sin(a)) > -HW;
  });
  if (inside.every((v) => !v) || inside.every((v) => v)) return inside.every((v) => v) ? [[0, 360]] : [];
  const start = inside.findIndex((v) => !v);
  const runs: [number, number][] = [];
  let from = -1;
  for (let k = 0; k <= n; k++) {
    const j = (start + k) % n;
    if (k < n && inside[j]) {
      if (from < 0) from = k;
    } else if (from >= 0) {
      runs.push([((start + from) % n) * STEP, ((start + from) % n) * STEP + (k - from - 1) * STEP]);
      from = -1;
    }
  }
  const all = runs.map(([a, b]) => ({ a, b, front: (((a + b) / 2) % 360 - 270 + 360) % 360 >= BEHIND_SPAN }));
  const reach = ((thick / 2 + HW) / Math.max(r, 1)) * (180 / Math.PI);
  const sorted = [...all].sort((p, q) => p.a - q.a);
  const out: Run[] = [];
  sorted.forEach((run, k) => {
    if (!run.front) return;
    const next = sorted[(k + 1) % sorted.length]!, prev = sorted[(k + sorted.length - 1) % sorted.length]!;
    const gapAfter = sorted.length > 1 ? (((next.a - run.b) % 360) + 360) % 360 : 360;
    const gapBefore = sorted.length > 1 ? (((run.a - prev.b) % 360) + 360) % 360 : 360;
    const a = run.a - Math.min(reach, gapBefore / 2), b = run.b + Math.min(reach, gapAfter / 2);
    out.push([((a % 360) + 360) % 360, ((a % 360) + 360) % 360 + (b - a)]);
  });
  return out;
}

// The front runs of a frame as the slots below use them: sorted, runs that touch joined.
function joined(found: Run[]): Run[] {
  const sorted = [...found].sort((p, q) => p[0] - q[0]);
  const out: Run[] = [];
  for (const run of sorted) {
    const last = out[out.length - 1];
    if (last && run[0] - last[1] <= BRIDGE) out[out.length - 1] = [last[0], Math.max(last[1], run[1])];
    else out.push(run);
  }
  return out;
}

export interface RingArcs {
  times: number[];
  // per frame: start and end of the first run, start and end of the second run
  rows: number[][];
}

export function ringArcs(outlines: ReadonlyArray<string>): RingArcs {
  const polygon = (path: string): V[] => {
    const n = (path.match(NUMBER) ?? []).map(Number);
    return Array.from({ length: n.length / 2 }, (_, i) => [n[2 * i]!, n[2 * i + 1]!] as V);
  };
  const step = (NOTE_TIMES[NOTE_TIMES.length - 1]! - NOTE_TIMES[0]!) / (NOTE_TIMES.length - 1);
  const per = RING_FRAMES.map((row) => {
    // The note's outline of the frame that is nearest in time (the ring's frames and the note's lie on the same 30 fps grid).
    const at = Math.min(outlines.length - 1, Math.max(0, Math.round((row[0]! - NOTE_TIMES[0]!) / step)));
    return joined(frontRuns(polygon(outlines[at]!), row[1]!, row[2]!, Math.max(1, row[3]! - row[4]! / 2), row[4]!));
  });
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
