// The banknote's outline of the Budgets picture with the tracing slips taken out. ui/budget-motion.ts holds the note's frame in
// every frame of the recording as a closed line: two long edges of 41 points each (the short edges are the straight lines that
// close it). Near the corners the tracing is noisy: one point of the edge sits a few pixels off the curve its neighbours make,
// the stroke follows it, and in some frames the corner shows as a stretched ear. Every point is compared with the curve through
// the points on both sides of it (a quadratic fitted to its neighbours, without the point itself, one-sided at the ends of an
// edge) and moved onto that curve when it is further from it than SLIP pixels, so real bends of the note stay and single-point
// kinks go.
const NUMBER = /-?\d+(?:\.\d+)?/g;
const EDGE = 41;
const SLIP = 1.5;
const SPAN = 3;
const HOOK_MAX = 12; // px: the furthest a hook is moved
const HOOK = 2; // points at each end of an edge that are put back on the edge's own line

type P = [number, number];

// Value at x0 of the least squares quadratic through (xs, ys).
function fitAt(xs: number[], ys: number[], x0: number): number {
  const n = xs.length;
  let s0 = n, s1 = 0, s2 = 0, s3 = 0, s4 = 0, b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < n; i++) {
    const x = xs[i]! - x0, y = ys[i]!;
    s1 += x; s2 += x * x; s3 += x ** 3; s4 += x ** 4;
    b0 += y; b1 += x * y; b2 += x * x * y;
  }
  // Solve [s0 s1 s2; s1 s2 s3; s2 s3 s4] c = b by Cramer's rule; the value at x0 (x = 0) is c0.
  const det = (a: number[]) => a[0]! * (a[4]! * a[8]! - a[5]! * a[7]!) - a[1]! * (a[3]! * a[8]! - a[5]! * a[6]!) + a[2]! * (a[3]! * a[7]! - a[4]! * a[6]!);
  const m = [s0, s1, s2, s1, s2, s3, s2, s3, s4];
  const d = det(m);
  if (Math.abs(d) < 1e-9) return ys[Math.floor(n / 2)]!;
  return det([b0, s1, s2, b1, s2, s3, b2, s3, s4]) / d;
}

function cleanEdge(edge: P[]): P[] {
  const out = edge.map((p) => [p[0], p[1]] as P);
  for (let i = 1; i < edge.length - 1; i++) {
    const near: number[] = [];
    for (let k = -SPAN; k <= SPAN; k++) if (k !== 0 && edge[i + k]) near.push(i + k);
    // At the ends only one side exists: use more points on it.
    if (i <= 1 || i >= edge.length - 2) {
      const side = i <= 1 ? 1 : -1;
      near.length = 0;
      for (let k = 1; k <= SPAN + 3; k++) if (edge[i + side * k]) near.push(i + side * k);
    }
    const t = near.map((j) => j);
    const fx = fitAt(t, near.map((j) => edge[j]![0]), i);
    const fy = fitAt(t, near.map((j) => edge[j]![1]), i);
    const off = Math.hypot(fx - edge[i]![0], fy - edge[i]![1]);
    if (off > SLIP && off <= HOOK_MAX) out[i] = [fx, fy];
  }
  // The last points of an edge, at its corners, are the least reliable (a hook of a few pixels at the very end shows as a stretched
  // ear on the corner): they are put on the straight continuation of the edge's six points before them.
  for (const end of [0, 1] as const) {
    const sign = end === 0 ? 1 : -1;
    const base = end === 0 ? 0 : edge.length - 1;
    const idx = Array.from({ length: 6 }, (_, k) => base + sign * (HOOK + k));
    const xs = idx.map((j) => j);
    for (let k = 0; k < HOOK; k++) {
      const at = base + sign * k;
      const to: P = [lineAt(xs, idx.map((j) => edge[j]![0]), at), lineAt(xs, idx.map((j) => edge[j]![1]), at)];
      // Only a small hook is a slip: where the corner is really far from the line (the note folds there, or the ring hides it and
      // the recording shows nothing to trace) the recorded point stays.
      if (Math.hypot(to[0] - edge[at]![0], to[1] - edge[at]![1]) <= HOOK_MAX) out[at] = to;
    }
  }
  return out;
}

// Value at x0 of the least squares line through (xs, ys).
function lineAt(xs: number[], ys: number[], x0: number): number {
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxx = 0, sxy = 0;
  for (let i = 0; i < n; i++) {
    sxx += (xs[i]! - mx) ** 2;
    sxy += (xs[i]! - mx) * (ys[i]! - my);
  }
  return my + (sxy / sxx) * (x0 - mx);
}

export function cleanOutline(path: string): string {
  const numbers = (path.match(NUMBER) ?? []).map(Number);
  const pts: P[] = [];
  for (let i = 0; i < numbers.length; i += 2) pts.push([numbers[i]!, numbers[i + 1]!]);
  const edges = [cleanEdge(pts.slice(0, EDGE)), cleanEdge(pts.slice(EDGE, 2 * EDGE))];
  const cleaned = [...edges[0]!, ...edges[1]!];
  let k = 0;
  return path.replace(NUMBER, () => {
    const p = cleaned[k >> 1]!;
    return p[k++ & 1]!.toFixed(1);
  });
}

// The same slip shows from frame to frame as a flicker: a point is off in one frame and on the curve in the next. After the
// single-frame slips are taken out, the frames are blended with their neighbours (1-2-1, twice), which keeps the note's own
// motion (it moves over many frames) and halves what is left of a one-frame jitter, twice. The first and last frames stay.
export function smoothNote(paths: ReadonlyArray<string>): string[] {
  const rows = paths.map((path) => (cleanOutline(path).match(NUMBER) ?? []).map(Number));
  let now = rows;
  for (let pass = 0; pass < 2; pass++) {
    const prev = now;
    now = prev.map((row, i) => (i === 0 || i === prev.length - 1 ? row : row.map((v, k) => (prev[i - 1]![k]! + 2 * v + prev[i + 1]![k]!) / 4)));
  }
  return paths.map((path, i) => {
    let k = 0;
    return path.replace(NUMBER, () => now[i]![k++]!.toFixed(1));
  });
}
