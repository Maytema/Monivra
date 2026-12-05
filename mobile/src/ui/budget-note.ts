// The banknote of the Budgets picture as a ribbon. ui/budget-motion.ts holds the note's frame in every frame of the recording
// as a closed line: two long edges of 41 points each, traced separately. The tracing is noisy near the corners (hooks of a few
// pixels, and more where the ring hides the corner), and the stroke follows every slip, so a corner looked stretched in some frames.
// A real note does not stretch: measured over the recording its width is 132 px (+-0.4) and its length 309 px (+-1.6), and what
// moves is only how it bends. So the shape is rebuilt as a ribbon: the middle line of the recorded edges is fitted by a smooth
// curve (slips that sit off the curve are not followed), sampled at equal steps of its own length, and the two edges are that line
// shifted to either side by half of the one width along ONE fixed direction (the recording shows the two edges always 120 degrees
// apart from each other, in every frame and at every point: the note is its middle line swept along that direction), so the short
// ends are straight and parallel and the corners are the same in every frame. The marks (the four half discs and the ellipse) are carried over by their place on the note: how far along the
// middle line and how far to the side, read from the recorded frame and put at the same place on the ribbon.
const NUMBER = /-?\d+(?:\.\d+)?/g;
const EDGE = 41;
const DEGREE = 7; // the bend of the middle line: a polynomial of this degree in the position along it (7: a lower degree cannot follow the bends and the shape jumps between frames)
const SAMPLES = 240;
const OUTLIER = 3.5; // px: a point of the middle line further than this from the first fit is left out of the second

type V = [number, number];

// Weighted least squares polynomial through (t, y): returns coefficients, lowest power first.
function polyFit(t: number[], y: number[], w: number[], degree: number): number[] {
  const n = degree + 1;
  const a: number[][] = Array.from({ length: n }, () => new Array<number>(n + 1).fill(0));
  for (let k = 0; k < t.length; k++) {
    const powers = Array.from({ length: 2 * n }, (_, p) => t[k]! ** p);
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) a[r]![c]! += w[k]! * powers[r + c]!;
      a[r]![n]! += w[k]! * powers[r]! * y[k]!;
    }
  }
  for (let col = 0; col < n; col++) {
    let best = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(a[r]![col]!) > Math.abs(a[best]![col]!)) best = r;
    [a[col], a[best]] = [a[best]!, a[col]!];
    const pivot = a[col]![col]! || 1e-12;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = a[r]![col]! / pivot;
      for (let c = col; c <= n; c++) a[r]![c]! -= f * a[col]![c]!;
    }
  }
  return a.map((row, i) => row[n]! / (row[i]! || 1e-12));
}
const evalPoly = (c: number[], t: number): number => c.reduceRight((s, k) => s * t + k, 0);

interface Fit {
  points: V[]; // EDGE points of the middle line at equal steps of its length
}

// The middle line of one recorded frame, smoothed.
function fitMiddle(path: string): Fit {
  const n = (path.match(NUMBER) ?? []).map(Number);
  const at = (i: number): V => [n[2 * i]!, n[2 * i + 1]!];
  // Point i of the first long edge faces point EDGE-1-i of the second (it runs the other way round the note).
  const mid: V[] = Array.from({ length: EDGE }, (_, i) => {
    const a = at(i), b = at(2 * EDGE - 1 - i);
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  });
  const t = mid.map((_, i) => i / (EDGE - 1));
  const fit = (w: number[]) => [polyFit(t, mid.map((p) => p[0]), w, DEGREE), polyFit(t, mid.map((p) => p[1]), w, DEGREE)] as const;
  let [cx, cy] = fit(t.map(() => 1));
  const w = t.map((tt, i) => (Math.hypot(evalPoly(cx, tt) - mid[i]![0], evalPoly(cy, tt) - mid[i]![1]) > OUTLIER ? 0 : 1));
  [cx, cy] = fit(w);
  // Equal steps of length along the fitted curve.
  const dense: V[] = Array.from({ length: SAMPLES + 1 }, (_, k) => [evalPoly(cx, k / SAMPLES), evalPoly(cy, k / SAMPLES)]);
  const sums = [0];
  for (let k = 1; k < dense.length; k++) sums.push(sums[k - 1]! + Math.hypot(dense[k]![0] - dense[k - 1]![0], dense[k]![1] - dense[k - 1]![1]));
  const total = sums[sums.length - 1]!;
  const points: V[] = [];
  let k = 0;
  for (let i = 0; i < EDGE; i++) {
    const want = (total * i) / (EDGE - 1);
    while (k < SAMPLES - 1 && sums[k + 1]! < want) k++;
    const f = (want - sums[k]!) / ((sums[k + 1]! - sums[k]!) || 1);
    points.push([dense[k]![0] + (dense[k + 1]![0] - dense[k]![0]) * f, dense[k]![1] + (dense[k + 1]![1] - dense[k]![1]) * f]);
  }
  return { points };
}

// Where a point stands on the ribbon: the fraction of the way along the middle line and the distance (along the fixed direction)
// from the middle line. The point is slid along the direction until it meets the middle line.
function place(points: V[], dir: V, p: V): { u: number; v: number } {
  const lengths = points.slice(1).map((q, i) => Math.hypot(q[0] - points[i]![0], q[1] - points[i]![1]));
  const total = lengths.reduce((a, b) => a + b, 0) || 1;
  let best = Infinity, u = 0, v = 0, before = 0;
  for (let i = 0; i < lengths.length; i++) {
    const a = points[i]!, b = points[i + 1]!;
    // p - (a + f (b - a)) = v dir  =>  cross(p - a - f (b - a), dir) = 0
    const ca = (p[0] - a[0]) * dir[1] - (p[1] - a[1]) * dir[0];
    const cb = (b[0] - a[0]) * dir[1] - (b[1] - a[1]) * dir[0];
    let f = Math.abs(cb) < 1e-9 ? 0 : ca / cb;
    f = Math.min(1, Math.max(0, f));
    const qx = a[0] + (b[0] - a[0]) * f, qy = a[1] + (b[1] - a[1]) * f;
    const along = (p[0] - qx) * dir[0] + (p[1] - qy) * dir[1];
    const miss = Math.hypot(p[0] - qx - along * dir[0], p[1] - qy - along * dir[1]);
    if (miss < best || (miss === best && Math.abs(along) < Math.abs(v))) {
      best = miss;
      u = (before + lengths[i]! * f) / total;
      v = along;
    }
    before += lengths[i]!;
  }
  return { u, v };
}

// The point at a fraction of the way along the middle line and a distance along the fixed direction.
function put(points: V[], dir: V, u: number, v: number): V {
  const x = Math.min(1, Math.max(0, u)) * (points.length - 1);
  const i = Math.min(points.length - 2, Math.floor(x));
  const f = x - i;
  const a = points[i]!, b = points[i + 1]!;
  return [a[0] + (b[0] - a[0]) * f + dir[0] * v, a[1] + (b[1] - a[1]) * f + dir[1] * v];
}

const fixed = (x: number) => (Math.round(x * 10) / 10).toString();

export interface Ribbon {
  outline: string[];
  marks: string[];
}

// Smooths a list of equally shaped number rows along the frames (1-2-1, `passes` times), the first and the last frame staying.
function blend(rows: number[][], passes: number): number[][] {
  let now = rows;
  for (let pass = 0; pass < passes; pass++) {
    const prev = now;
    now = prev.map((row, i) => (i === 0 || i === prev.length - 1 ? row : row.map((v, k) => (prev[i - 1]![k]! + 2 * v + prev[i + 1]![k]!) / 4)));
  }
  return now;
}

export function ribbon(outlines: ReadonlyArray<string>, marks: ReadonlyArray<string>): Ribbon {
  const fits = outlines.map(fitMiddle);
  const width = outlines.reduce((sum, path) => {
    const n = (path.match(NUMBER) ?? []).map(Number);
    let s = 0;
    for (let i = 0; i < EDGE; i++) s += Math.hypot(n[2 * i]! - n[2 * (2 * EDGE - 1 - i)]!, n[2 * i + 1]! - n[2 * (2 * EDGE - 1 - i) + 1]!);
    return sum + s / EDGE;
  }, 0) / outlines.length;
  // The direction from the second long edge to the first, the same everywhere (mean over all frames and points).
  let sx = 0, sy = 0;
  for (const path of outlines) {
    const n = (path.match(NUMBER) ?? []).map(Number);
    for (let i = 0; i < EDGE; i++) {
      const dx = n[2 * i]! - n[2 * (2 * EDGE - 1 - i)]!, dy = n[2 * i + 1]! - n[2 * (2 * EDGE - 1 - i) + 1]!;
      const l = Math.hypot(dx, dy) || 1;
      sx += dx / l;
      sy += dy / l;
    }
  }
  const dl = Math.hypot(sx, sy) || 1;
  const dir: V = [sx / dl, sy / dl];
  // The middle lines blended along the frames, then the ribbon is built on them.
  const smooth = blend(fits.map((f) => f.points.flatMap((p) => p)), 2).map((row) => Array.from({ length: EDGE }, (_, i) => [row[2 * i]!, row[2 * i + 1]!] as V));
  const outline = smooth.map((points) => {
    const a = points.map((p) => [p[0] + dir[0] * (width / 2), p[1] + dir[1] * (width / 2)] as V);
    const b = points.map((p) => [p[0] - dir[0] * (width / 2), p[1] - dir[1] * (width / 2)] as V).reverse();
    return "M" + [...a, ...b].map((p) => `${fixed(p[0])} ${fixed(p[1])}`).join("L") + "Z";
  });
  // The marks belong to the note, so their place on it is the same in every frame: each coordinate pair is read against the recorded
  // middle line in every frame (how far along, how far to the side), the middle value over all frames is taken (the recording moves a
  // mark by a few pixels from frame to frame, which made the half discs and the ellipse look like separate pieces), and it is put on
  // the ribbon of every frame. The text of a mark keeps its commands, radii and flags; only coordinates move.
  const seen: { u: number; v: number }[][] = marks.map((path, f) => {
    const list: { u: number; v: number }[] = [];
    for (const [, command, body] of path.matchAll(/([MLACZ])([^MLACZ]*)/g)) {
      const q = (body!.match(NUMBER) ?? []).map(Number);
      if (command === "A") list.push(place(fits[f]!.points, dir, [q[5]!, q[6]!]));
      else for (let i = 0; i < q.length; i += 2) list.push(place(fits[f]!.points, dir, [q[i]!, q[i + 1]!]));
    }
    return list;
  });
  const middle = (values: number[]) => [...values].sort((x, y) => x - y)[Math.floor(values.length / 2)]!;
  const fixedAt = seen[0]!.map((_, k) => ({ u: middle(seen.map((row) => row[k]!.u)), v: middle(seen.map((row) => row[k]!.v)) }));
  const marksOut = marks.map((path, f) => {
    let k = 0;
    let text = "";
    for (const [, command, body] of path.matchAll(/([MLACZ])([^MLACZ]*)/g)) {
      const q = (body!.match(NUMBER) ?? []).map(Number);
      text += command;
      const next = () => {
        const at = fixedAt[k++]!;
        const p = put(smooth[f]!, dir, at.u, at.v);
        return `${fixed(p[0])} ${fixed(p[1])}`;
      };
      if (command === "A") text += `${q[0]} ${q[1]} ${q[2]} ${q[3]} ${q[4]} ` + next();
      else text += q.length ? Array.from({ length: q.length / 2 }, next).join(" ") : "";
    }
    return text;
  });
  return { outline, marks: marksOut };
}
