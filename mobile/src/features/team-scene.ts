// The picture of the About page, drawn as layers: a team around one window of the app. It is a pure function of time,
// frame(t, colours) → list of shapes, so the application draws it with react-native-svg and the tests and the preview
// draw the very same shapes. Nothing in it is random.
//
// The story plays once, in MAIN seconds, and the people stop in the last pose:
//   the man on top waves, then takes a new tile by its top corners, lowers it into the window (it lands a little
//   crooked) and straightens it → a check mark pops up → the man below, who has been watching him all along, gives a
//   thumbs up and looks at the viewer → the man on top waves again. Meanwhile the woman, who watches too, sees that one
//   block of the list stands crooked, pushes it straight, and ticks a box in her notebook.
// Every pose comes from keyframes (times in seconds, eased with a smooth cubic that stops at turning points), arms are
// solved as two bones from the shoulder to the wrist, and the outline of every limb is computed from its joints.
// After the story only small things go on moving, very slowly (flagged `amb`): the gears, the dotted lines with their
// dots, the specks of light, a blink. Those repeat every AMBIENT seconds, so a loop of that length has no jump.
export const MAIN = 5.4;
export const AMBIENT = 24;
// The visible part of the drawing (it is drawn on a 600 × 520 sheet; the bodies are cut off at the bottom edge).
export const VIEW = { x: 30, y: 14, w: 540, h: 486 } as const;

export interface SceneColors {
  ink: string; // dark details of faces, the tablet
  bg: string; // paper
  soft: string; // a light tint of the accent
  muted: string;
  accent: string;
  onAccent: string;
  positive: string; // the check mark
}

type Style = {
  fill?: string;
  stroke?: string;
  sw?: number;
  op?: number;
  cap?: "round" | "butt";
  dash?: string;
  dashOffset?: number;
  rot?: readonly [number, number, number];
  amb?: boolean; // part of the ambient motion that goes on after the story has ended
};
export type Shape =
  | ({ k: "rect"; x: number; y: number; w: number; h: number; r?: number } & Style)
  | ({ k: "circle"; x: number; y: number; r: number } & Style)
  | ({ k: "path"; d: string } & Style);

type Pt = readonly [number, number];
type Rot = readonly [number, number, number];

// ── The timeline (seconds). Each beat overlaps the next a little, so the picture never stands still while it plays.
const BEAT = {
  wave1: [0, 0.85], // the man on top waves (raised hand)
  reach: [0.85, 1.15], // his left hand goes to the tile's top left corner and carries it along the window
  join: [1.55, 1.85], // his right hand joins it once the tile is near its place (it never reaches across his chest)
  carry: [1.3, 2.05], // after a small lift, the tile goes down into its slot
  land: 2.05, // it touches down a little crooked, squashes a bit
  adjust: [2.3, 2.75], // both hands nudge it straight; the dashed slot fades once it sits
  check: 2.9, // the check mark pops
  release: [2.8, 3.4], // his hands let go; the right one rests on the ledge, the left one rises again
  thumb: [2.9, 3.65], // the man below raises a thumbs up, then nods and wiggles the thumb
  wave2: [3.4, 5.4], // the man on top waves again and holds his hand up
  fix: [3.0, 4.05], // the woman reaches for the crooked block of the list, pushes it straight and takes her hand back
  write: [4.2, 5.2], // and ticks a box in her notebook
} as const;

// Where each person looks, 0..1 (0: at the window and the tile, 1: at the viewer). Who looks at the viewer, and when:
// the man on top greets the viewer while he waves (at the start and at the end) and watches the tile in between; the
// man below looks at the window, and at the viewer once he gives his thumbs up; the woman watches the window all along.
export const GAZE = {
  top: (q: number) => kf(q, [[0, 1], [0.7, 1], [1.05, 0], [3.0, 0], [3.45, 1], [5.4, 1]]),
  woman: (q: number) => kf(q, [[0, 0], [5.4, 0]]),
  man: (q: number) => kf(q, [[0, 0], [2.9, 0], [3.3, 1], [5.4, 1]]),
};

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const lerpPt = (a: Pt, b: Pt, k: number): Pt => [lerp(a[0], b[0], k), lerp(a[1], b[1], k)];
const inOut = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const span = (t: number, a: number, b: number) => inOut(clamp((t - a) / (b - a)));
const backOut = (k: number) => 1 + 2.4 * Math.pow(k - 1, 3) + 1.4 * Math.pow(k - 1, 2);
const rad = (deg: number) => (deg * Math.PI) / 180;
const f1 = (n: number) => n.toFixed(1);
const P = (q: Pt) => `${f1(q[0])} ${f1(q[1])}`;

// A keyframed value: [time, value] pairs, interpolated with a monotone cubic. It eases out of the first key and into
// the last one, passes through the keys in between with their speed, and stops at every turning point (an overshoot,
// the end of a swing), so poses settle naturally.
type Key = readonly [number, number];
function kf(t: number, ks: readonly Key[]): number {
  const n = ks.length;
  if (t <= ks[0]![0]) return ks[0]![1];
  if (t >= ks[n - 1]![0]) return ks[n - 1]![1];
  let i = 0;
  while (t > ks[i + 1]![0]) i++;
  const slope = (j: number) => {
    if (j === 0 || j === n - 1) return 0;
    const s0 = (ks[j]![1] - ks[j - 1]![1]) / (ks[j]![0] - ks[j - 1]![0]);
    const s1 = (ks[j + 1]![1] - ks[j]![1]) / (ks[j + 1]![0] - ks[j]![0]);
    return s0 * s1 <= 0 ? 0 : (2 * s0 * s1) / (s0 + s1);
  };
  const [t0, v0] = ks[i]!;
  const [t1, v1] = ks[i + 1]!;
  const h = t1 - t0;
  const m0 = slope(i) * h;
  const m1 = slope(i + 1) * h;
  const k = (t - t0) / h;
  const k2 = k * k;
  const k3 = k2 * k;
  return (2 * k3 - 3 * k2 + 1) * v0 + (k3 - 2 * k2 + k) * m0 + (-2 * k3 + 3 * k2) * v1 + (k3 - k2) * m1;
}
type PtKey = readonly [number, number, number];
const kfPt = (t: number, ks: readonly PtKey[]): Pt => [kf(t, ks.map((q) => [q[0], q[1]] as const)), kf(t, ks.map((q) => [q[0], q[2]] as const))];

function hex(c: string): [number, number, number] {
  const v = /^#([0-9a-f]{6})$/i.exec(c)?.[1] ?? "808080";
  return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)];
}
export function mixColor(a: string, b: string, k: number): string {
  const x = hex(a);
  const y = hex(b);
  return "#" + [0, 1, 2].map((i) => Math.round(lerp(x[i]!, y[i]!, k)).toString(16).padStart(2, "0")).join("");
}

// ── Geometry.
// A two-bone arm from the shoulder s towards the wrist h: where the elbow is, and where the wrist ends (within reach).
// `bend` is the side of the elbow (+1: clockwise from the line shoulder→wrist, −1: the other side). It is a number, not
// a switch: an arm that has to change sides (a hanging arm, then one reaching up) turns its elbow round gradually, as
// if it went past the camera for a moment, instead of flipping.
function ik(s: Pt, h: Pt, l1: number, l2: number, bend: number): { e: Pt; w: Pt } {
  const dx = h[0] - s[0];
  const dy = h[1] - s[1];
  const dist = Math.hypot(dx, dy) || 1;
  const d = clamp(dist, Math.abs(l1 - l2) + 1, l1 + l2 - 0.01);
  const ux = dx / dist;
  const uy = dy / dist;
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const hh = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const px = -uy * bend;
  const py = ux * bend;
  return { e: [s[0] + ux * a + px * hh, s[1] + uy * a + py * hh], w: [s[0] + ux * d, s[1] + uy * d] };
}
// A limb segment: a closed outline from a (radius ra) to b (radius rb) with rounded ends and slightly full sides.
// All outlines turn the same way, so several of them can share one path and merge into one silhouette.
function capsule(a: Pt, b: Pt, ra: number, rb: number, bulge = 0): string {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy) || 0.001;
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;
  const at = (k: number, side: number, r: number): Pt => [a[0] + ux * len * k + nx * r * side, a[1] + uy * len * k + ny * r * side];
  const r13 = lerp(ra, rb, 1 / 3) + bulge;
  const r23 = lerp(ra, rb, 2 / 3) + bulge;
  return (
    `M${P(at(0, 1, ra))} C${P(at(1 / 3, 1, r13))} ${P(at(2 / 3, 1, r23))} ${P(at(1, 1, rb))}` +
    ` A${f1(rb)} ${f1(rb)} 0 0 0 ${P(at(1, -1, rb))} C${P(at(2 / 3, -1, r23))} ${P(at(1 / 3, -1, r13))} ${P(at(0, -1, ra))}` +
    ` A${f1(ra)} ${f1(ra)} 0 0 0 ${P(at(0, 1, ra))}Z`
  );
}
const circ = (c: Pt, r: number) => `M${f1(c[0] - r)} ${f1(c[1])} a${f1(r)} ${f1(r)} 0 1 0 ${f1(2 * r)} 0 a${f1(r)} ${f1(r)} 0 1 0 ${f1(-2 * r)} 0Z`;
// A smooth closed shape through the given points (Catmull-Rom turned into cubic Béziers), always turning one way.
function blob(pts: readonly Pt[]): string {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!;
    const q = pts[(i + 1) % pts.length]!;
    area += p[0] * q[1] - q[0] * p[1];
  }
  const ps = area > 0 ? [...pts].reverse() : pts;
  const n = ps.length;
  let d = `M${P(ps[0]!)}`;
  for (let i = 0; i < n; i++) {
    const p0 = ps[(i - 1 + n) % n]!;
    const p1 = ps[i]!;
    const p2 = ps[(i + 1) % n]!;
    const p3 = ps[(i + 2) % n]!;
    d += ` C${P([p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6])} ${P([p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6])} ${P(p2)}`;
  }
  return d + "Z";
}
// A smooth open line through the points (for creases, brows, mouths).
function curve(pts: readonly Pt[]): string {
  const n = pts.length;
  let d = `M${P(pts[0]!)}`;
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)]!;
    const p1 = pts[i]!;
    const p2 = pts[i + 1]!;
    const p3 = pts[Math.min(n - 1, i + 2)]!;
    d += ` C${P([p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6])} ${P([p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6])} ${P(p2)}`;
  }
  return d;
}
// A local frame: origin o, x along the angle `ang` (radians), y to its clockwise side (mirrored when mir = −1).
type Frame = (x: number, y: number) => Pt;
const frameAt = (o: Pt, ang: number, mir = 1, k = 1): Frame => {
  const c = Math.cos(ang) * k;
  const s = Math.sin(ang) * k;
  return (x, y) => [o[0] + c * x - s * y * mir, o[1] + s * x + c * y * mir];
};
const HAND = 1.15; // hands are drawn in their own units and scaled by this
const angleOf = (a: Pt, b: Pt) => Math.atan2(b[1] - a[1], b[0] - a[0]);

function gear(cx: number, cy: number, outer: number, inner: number, teeth: number): string {
  const pts: string[] = [];
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    for (const [da, r] of [[0.05, inner], [0.2, outer], [0.5, outer], [0.65, inner]] as const) {
      const ang = a + da * step * 1.5;
      pts.push(`${f1(cx + Math.cos(ang) * r)} ${f1(cy + Math.sin(ang) * r)}`);
    }
  }
  return "M" + pts.join(" L") + " Z";
}

const SKIN_TOP = "#f0bf9a";
const SKIN_WOMAN = "#f6cdb0";
const SKIN_MAN = "#c98b63";
const HAIR_BLOND = "#f2b53b";
const HAIR_BLOND_SHADE = "#d8932a";
const HAIR_BLACK = "#2b2433";
const HAIR_BLACK_LIGHT = "#5a4e68";
const FACE = "#2a2230";
const GOLD = "#f4b63f";
const shadeOf = (skin: string) => mixColor(skin, "#8a4030", 0.3);

// The head, drawn facing +x in its own frame (centre of the skull at 0,0; about 52 high).
const HEAD: readonly Pt[] = [[-25, -4], [-21, -21], [-7, -30], [9, -29], [21, -20], [25, -7], [26, 3], [24, 13], [19, 23], [11, 29], [1, 30], [-10, 25], [-20, 14]];
const EAR: readonly Pt[] = [[-6, -3], [-1, 0], [-1, 9], [-6, 13], [-11, 7], [-11, 0]];

// t: seconds since the story began. `clock`: a running time for the ambient motion alone (it can keep going when the
// story is played again, so the gears do not jump); it is t when not given.
export function frame(t: number, c: SceneColors, clock: number = t): Shape[] {
  const out: Shape[] = [];
  const add = (s: Shape) => out.push(s);
  const m = Math.min(Math.max(t, 0), MAIN); // the story's own clock; it stops at MAIN
  const a = ((clock % AMBIENT) + AMBIENT) % AMBIENT; // the ambient clock; it never stops, and repeats
  const wave = (perAmbient: number, phase = 0) => Math.sin(2 * Math.PI * (a * perAmbient / AMBIENT + phase));
  const shirt = mixColor(c.accent, c.ink, 0.28);
  const shirtShade = mixColor(shirt, "#000000", 0.2);
  const shirtLight = c.accent;
  const shirtLightShade = mixColor(shirtLight, "#000000", 0.16);
  const tint = mixColor(c.accent, c.bg, 0.55);
  const pale = mixColor(c.accent, c.bg, 0.8);

  const fillPath = (d: string, fill: string, rot?: Rot) => add(rot ? { k: "path", d, fill, rot } : { k: "path", d, fill });
  const line = (d: string, color: string, sw: number, rot?: Rot, op?: number) => {
    const s: Shape = { k: "path", d, stroke: color, sw, cap: "round", fill: "none" };
    if (rot) s.rot = rot;
    if (op !== undefined) s.op = op;
    add(s);
  };

  // ── Arms and hands.
  type ArmSpec = { l1: number; l2: number; bend: number; r: readonly [number, number, number]; skin: string; sleeve: string; sleeveShade: string; sleeveTo: number };
  // Upper arm and forearm as one silhouette with a rounded elbow, a sleeve over the top; returns the joints.
  const arm = (s: Pt, target: Pt, A: ArmSpec) => {
    const { e, w } = ik(s, target, A.l1, A.l2, A.bend);
    const [r0, r1, r2] = A.r;
    fillPath(capsule(s, e, r0, r1, 0.6) + capsule(e, w, r1 * 0.96, r2, 0.9), A.skin);
    // a soft shade along the underside of the forearm
    const fa = angleOf(e, w);
    const side = Math.sign(A.bend) || 1;
    const off = (p: Pt, r: number): Pt => [p[0] - Math.sin(fa) * r * side, p[1] + Math.cos(fa) * r * side];
    line(`M${P(off(lerpPt(e, w, 0.18), r1 * 0.55))} L${P(off(lerpPt(e, w, 0.7), r2 * 0.6))}`, shadeOf(A.skin), 2.2, undefined, 0.55);
    const sr = 2.6;
    let sleeveEnd: Pt;
    let hemR: number;
    let hemAng: number;
    if (A.sleeveTo <= 1) {
      sleeveEnd = lerpPt(s, e, A.sleeveTo);
      hemR = lerp(r0, r1, A.sleeveTo) + sr;
      add({ k: "path", d: capsule(s, sleeveEnd, r0 + sr + 1, hemR, 0.5), fill: A.sleeve, stroke: A.sleeveShade, sw: 1.3 });
      hemAng = angleOf(s, e);
    } else {
      sleeveEnd = lerpPt(e, w, A.sleeveTo - 1);
      hemR = lerp(r1, r2, A.sleeveTo - 1) + sr;
      add({ k: "path", d: capsule(s, e, r0 + sr + 1, r1 + sr, 0.5) + capsule(e, sleeveEnd, r1 + sr, hemR, 0.3), fill: A.sleeve, stroke: A.sleeveShade, sw: 1.3 });
      hemAng = fa;
    }
    const nx = -Math.sin(hemAng);
    const ny = Math.cos(hemAng);
    const back: Pt = [sleeveEnd[0] - Math.cos(hemAng) * 3, sleeveEnd[1] - Math.sin(hemAng) * 3];
    line(`M${P([back[0] + nx * (hemR - 1.5), back[1] + ny * (hemR - 1.5)])} L${P([back[0] - nx * (hemR - 1.5), back[1] - ny * (hemR - 1.5)])}`, A.sleeveShade, 2.2);
    return { e, w, fa };
  };
  // An open hand seen from the palm side, fingers along +x of its frame, the thumb on the +y side.
  const openHand = (F: Frame, skin: string, spread = 1) => {
    const palm: Pt[] = [[-1, -6.5], [7, -9], [17, -9.5], [21, -6.5], [21.5, 5], [17, 9], [7, 9.5], [0, 7]].map(([x, y]) => F(x!, y!));
    let d = blob(palm);
    const fingers = [[-6.3, 11, 2.25, -0.2], [-2.1, 14, 2.55, -0.07], [2.2, 15, 2.6, 0.06], [6.4, 13.5, 2.5, 0.19]] as const;
    for (const [y, len, r, o] of fingers) {
      const ang = o * spread;
      d += capsule(F(17, y), F(17 + Math.cos(ang) * len, y + Math.sin(ang) * len), HAND * (r), HAND * (r * 0.86));
    }
    d += capsule(F(4, 6), F(10, 13.5), HAND * 3.6, HAND * 3.1) + capsule(F(10, 13.5), F(16.5, 17.5), HAND * 3.1, HAND * 2.6);
    fillPath(d, skin);
    line(curve([F(5, -3), F(10, 1), F(9, 6)]), shadeOf(skin), 1.4, undefined, 0.7);
  };
  // A hand that holds something: the fingers curled round it (their tips side by side towards +x), the thumb on −y.
  const gripHand = (F: Frame, skin: string) => {
    let d = blob([[-1, -8], [9, -10.5], [19, -10], [24, -5.5], [24.5, 5], [20, 10], [9, 10.5], [-1, 8]].map(([x, y]) => F(x!, y!)));
    d += capsule(F(4, -8), F(13, -12), HAND * 3.4, HAND * 3);
    fillPath(d, skin);
    for (const y of [-4.6, 0.2, 5]) line(`M${P(F(16, y))} L${P(F(23.5, y))}`, shadeOf(skin), 1.2);
    line(curve([F(9, -10.5), F(11, -6), F(15, -5)]), shadeOf(skin), 1.2, undefined, 0.7);
  };
  // A fist with the thumb up (the forearm along +x of the frame): the curled fingers stacked along it, their knuckles on
  // the −y side, and a short thumb standing up from the top, turned by thumbAng (radians).
  const thumbUp = (F: Frame, skin: string, thumbAng: number) => {
    const sh = shadeOf(skin);
    fillPath(blob([[0, -9], [8, -12], [21, -12.5], [26.5, -9], [27, 3], [23, 10], [10, 11], [0, 9]].map(([x, y]) => F(x!, y!))), skin);
    for (const x of [8.5, 14, 19.5]) line(`M${P(F(x, -12))} L${P(F(x + 0.5, -3))}`, sh, 1.4);
    const base: Pt = [21, 5];
    const tip: Pt = [base[0] + Math.cos(thumbAng) * 16, base[1] + Math.sin(thumbAng) * 16];
    fillPath(capsule(F(base[0], base[1]), F(tip[0], tip[1]), HAND * 5, HAND * 4.3, 0.4), skin);
    line(curve([F(26, -1.5), F(24, 2), F(22.5, 0.5)]), sh, 1.4);
    line(`M${P(F(tip[0] - 4 * Math.cos(thumbAng) + 2.2 * Math.sin(thumbAng), tip[1] - 4 * Math.sin(thumbAng) - 2.2 * Math.cos(thumbAng)))} L${P(F(tip[0] - 0.5 * Math.cos(thumbAng) + 2.2 * Math.sin(thumbAng), tip[1] - 0.5 * Math.sin(thumbAng) - 2.2 * Math.cos(thumbAng)))}`, mixColor(skin, "#ffffff", 0.35), 2.2);
  };

  // ── Heads. `dir` = +1 faces right, −1 faces left; rot turns the whole head about the neck.
  const blink = (period: number, phase: number) => ((a + phase) % period) / period < 0.03;
  const eye = (p: Pt, r: number, shut: boolean, rot: Rot) =>
    shut
      ? add({ k: "path", d: `M${f1(p[0] - r - 0.8)} ${f1(p[1] + 0.6)} Q${f1(p[0])} ${f1(p[1] + 2)} ${f1(p[0] + r + 0.8)} ${f1(p[1] + 0.6)}`, stroke: FACE, sw: 1.8, cap: "round", fill: "none", rot, amb: true })
      : add({ k: "path", d: `M${f1(p[0])} ${f1(p[1] - r * 1.25)} a${f1(r)} ${f1(r * 1.25)} 0 1 0 0.01 0Z`, fill: FACE, rot, amb: true });
  type HeadSpec = { at: Pt; dir: 1 | -1; cam: number; skin: string; rot: Rot; blinkAt: readonly [number, number]; ear: boolean; brow: string; glasses?: boolean; hair: (H: Frame) => void; hairBack?: (H: Frame) => void };
  const head = (o: HeadSpec) => {
    const H: Frame = (x, y) => [o.at[0] + o.dir * x, o.at[1] + y];
    const sh = shadeOf(o.skin);
    o.hairBack?.(H);
    fillPath(blob(HEAD.map(([x, y]) => H(x, y))), o.skin, o.rot);
    // `cam` (0..1) turns the face from the side it looks at towards the viewer: the features slide towards the middle
    // of the face, the far ones a little less than the near ones.
    const k = o.cam;
    const nE = -8 * k; // near eye, brow
    const fE = -6 * k; // far eye, brow
    const ns = -7 * k; // nose
    const ms = -6 * k; // mouth, cheek
    // the nose, a little beyond the face line, and its shadow
    fillPath(blob([H(23 + ns, -1), H(30.5 + ns, 10), H(27 + ns, 13.5), H(22 + ns, 12)]), o.skin, o.rot);
    line(curve([H(24 + ns, 12.5), H(27.5 + ns, 13.2)]), sh, 1.6, o.rot);
    if (o.ear) {
      fillPath(blob(EAR.map(([x, y]) => H(x, y))), o.skin, o.rot);
      line(curve([H(-4, 1), H(-8, 4), H(-5, 9)]), sh, 1.6, o.rot);
    }
    o.hair(H);
    const shut = blink(o.blinkAt[0], o.blinkAt[1]);
    eye(H(10 + nE, 2), 2.5, shut, o.rot);
    eye(H(22 + fE, 1.5), 2, shut, o.rot);
    line(curve([H(4 + nE, -7), H(9 + nE, -9.5), H(15 + nE, -8)]), o.brow, 2.2, o.rot);
    line(curve([H(19.5 + fE, -8.5), H(24.5 + fE, -7.5)]), o.brow, 2, o.rot);
    line(curve([H(10 + ms, 19.5), H(15 + ms, 22), H(20.5 + ms, 19.5)]), sh, 2, o.rot);
    add({ k: "circle", x: H(9 + ms, 11)[0], y: H(9 + ms, 11)[1], r: 4.5, fill: "#f08a7a", op: 0.22, rot: o.rot });
    if (o.glasses) {
      const g = { stroke: FACE, sw: 1.7, fill: "none", rot: o.rot } as const;
      add({ k: "circle", x: H(10 + nE, 2)[0], y: H(10 + nE, 2)[1], r: 6.6, ...g });
      add({ k: "path", d: `M${P(H(23 + fE, 1.5))} m-4.2 0 a4.2 6 0 1 0 8.4 0 a4.2 6 0 1 0 -8.4 0`, ...g });
      add({ k: "path", d: `M${P(H(16.6 + (nE + fE) / 2, 1))} Q${P(H(17.7 + (nE + fE) / 2, -0.5))} ${P(H(18.8 + (nE + fE) / 2, 1))} M${P(H(3.4 + nE, 1))} L${P(H(-4 + nE, -1))}`, ...g, cap: "round" });
    }
  };

  // ── Behind: gears and dotted lines around the window (ambient).
  add({ k: "path", d: gear(458, 118, 50, 40, 10), fill: pale, rot: [(a / AMBIENT) * 360, 458, 118], amb: true });
  add({ k: "circle", x: 458, y: 118, r: 14, fill: c.bg, amb: true });
  add({ k: "path", d: gear(130, 214, 34, 27, 8), fill: pale, rot: [-(a / AMBIENT) * 360 * 1.5, 130, 214], amb: true });
  add({ k: "circle", x: 130, y: 214, r: 9, fill: c.bg, amb: true });
  const dashShift = -(a / AMBIENT) * 24;
  add({ k: "path", d: "M168 226 V138 Q168 112 194 112 H222", stroke: c.accent, sw: 2.2, dash: "3 5", dashOffset: dashShift, cap: "round", fill: "none", op: 0.65, amb: true });
  add({ k: "path", d: "M432 226 V150 Q432 128 410 128 H392", stroke: c.accent, sw: 2.2, dash: "3 5", dashOffset: -dashShift, cap: "round", fill: "none", op: 0.65, amb: true });
  add({ k: "circle", x: 168, y: 226, r: 4.5, fill: GOLD, op: 0.7 + 0.3 * wave(2), amb: true });
  add({ k: "circle", x: 222, y: 112, r: 4, fill: c.accent, op: 0.5 + 0.4 * wave(2, 0.5), amb: true });
  add({ k: "circle", x: 392, y: 128, r: 4, fill: c.accent, op: 0.5 + 0.4 * wave(2, 0.25), amb: true });
  const specks: [number, number, number, number, number][] = [
    [96, 150, 7, 1, 0],
    [530, 214, 8, 2, 0.35],
    [70, 290, 6, 2, 0.7],
    [530, 40, 6, 1, 0.2],
  ];
  for (const [x, y, s, n, ph] of specks) add({ k: "path", d: `M${x - s} ${y} H${x + s} M${x} ${y - s} V${y + s}`, stroke: c.accent, sw: 2.6, cap: "round", fill: "none", op: 0.15 + 0.7 * (0.5 + 0.5 * wave(n, ph)), amb: true });

  // ── The man on top. His body is behind the window (only the chest shows above it), he is turned three quarters to
  // the left, towards the tile; his arms come over the window's top edge, in front of it.
  // He leans down while he carries the tile and straightens up afterwards; the head follows the chest a moment later.
  const leanX = (q: number) => kf(q, [[0, 0], [0.9, 0], [1.2, -5], [1.4, -4], [2.05, 6], [2.8, 6], [3.25, -1.5], [3.5, 0], [3.8, 0.8], [4.7, 0], [5.4, 0]]);
  const leanY = (q: number) => kf(q, [[0, 0], [0.85, 0], [1.15, 5], [1.3, 2], [1.8, 13], [2.05, 16], [2.3, 16], [2.45, 15], [2.6, 16], [2.8, 16], [3.05, 7], [3.35, -1.5], [3.6, 0], [3.9, -1], [4.7, 0], [5.4, 0]]);
  const gx = leanX(m);
  const gy = leanY(m);
  const hx = leanX(m - 0.07);
  const hy = leanY(m - 0.07);
  // the head looks down at the tile while he works (negative: chin down), up while he waves
  const look = kf(m - 0.08, [[0, 5], [0.8, 5], [1.1, -7], [1.6, -12], [2.1, -16], [2.8, -16], [3.05, -12], [3.45, 6], [3.6, 7], [3.85, 4], [4.7, 5], [5.4, 5]]);
  const topRot: Rot = [look, 356 + hx, 114 + hy];
  const SL: Pt = [327 + gx, 126 + gy]; // his shoulders (left and right on the picture)
  const SR: Pt = [399 + gx, 124 + gy];
  fillPath(capsule([355 + hx, 98 + hy], [357 + gx, 120 + gy], 9.5, 10.5), SKIN_TOP);
  fillPath(blob([[350 + hx, 106 + hy], [362 + hx, 104 + hy], [366 + gx, 113 + gy], [354 + gx, 116 + gy]]), shadeOf(SKIN_TOP));
  fillPath(blob([[300 + gx, 215], [304 + gx, 148 + gy], [312 + gx, 128 + gy], [330 + gx, 113 + gy], [352 + gx, 110 + gy], [364 + gx, 110 + gy], [388 + gx, 110 + gy], [406 + gx, 118 + gy], [418 + gx, 138 + gy], [422 + gx, 215]]), shirt);
  fillPath(blob([[394 + gx, 116 + gy], [410 + gx, 124 + gy], [419 + gx, 145 + gy], [421 + gx, 210], [404 + gx, 210], [402 + gx, 150 + gy]]), shirtShade);
  line(curve([[343 + gx, 112 + gy], [356 + gx, 120 + gy], [371 + gx, 112 + gy]]), shirtShade, 3);
  head({
    at: [352 + hx, 74 + hy],
    dir: -1,
    cam: GAZE.top(m),
    skin: SKIN_TOP,
    rot: topRot,
    blinkAt: [5.7, 0.4],
    ear: true,
    brow: HAIR_BLOND_SHADE,
    hair: (H) => {
      fillPath(blob([[-27, 6], [-28, -12], [-21, -28], [-7, -37], [9, -38], [23, -33], [33, -24], [25, -18], [17, -19], [9, -15], [2, -18], [-6, -13], [-12, -6], [-13, 4], [-19, 9]].map(([x, y]) => H(x!, y!))), HAIR_BLOND, topRot);
      line(curve([H(-14, -27), H(2, -31), H(18, -28), H(27, -24)]), HAIR_BLOND_SHADE, 2, topRot);
      line(curve([H(-22, -12), H(-16, -16), H(-8, -16)]), HAIR_BLOND_SHADE, 1.8, topRot);
    },
  });

  // ── The window: the app, with the empty place for a new tile.
  const W = { x: 150, y: 150, w: 300, h: 260 };
  add({ k: "rect", x: W.x, y: W.y, w: W.w, h: W.h, r: 14, fill: mixColor(c.bg, tint, 0.6) });
  add({ k: "rect", x: W.x, y: W.y, w: W.w, h: 28, r: 14, fill: mixColor(c.soft, c.accent, 0.3) });
  add({ k: "rect", x: W.x, y: W.y + 14, w: W.w, h: 14, fill: mixColor(c.soft, c.accent, 0.3) });
  for (let i = 0; i < 3; i++) add({ k: "circle", x: W.x + 18 + i * 13, y: W.y + 14, r: 3.6, fill: c.bg, op: 0.9 });
  add({ k: "rect", x: 170, y: 190, w: 260, h: 64, r: 12, fill: c.accent });
  add({ k: "rect", x: 186, y: 204, w: 64, h: 7, r: 3.5, fill: c.onAccent, op: 0.7 });
  add({ k: "rect", x: 186, y: 220, w: 112, h: 14, r: 7, fill: c.onAccent });
  for (let i = 0; i < 4; i++) add({ k: "rect", x: 350 + i * 17, y: 238 - [14, 24, 18, 32][i]!, w: 10, h: [14, 24, 18, 32][i]!, r: 3, fill: c.onAccent, op: 0.55 + i * 0.12 });
  // the second block of the list stands a little crooked until the woman pushes it straight
  const [f0, f1_] = BEAT.fix;
  const rowTilt = kf(m, [[0, -6], [f0 + 0.45, -6], [f0 + 0.65, 1.4], [f0 + 0.85, 0]]);
  const rowDy = kf(m, [[0, 3], [f0 + 0.45, 3], [f0 + 0.65, -0.6], [f0 + 0.85, 0]]);
  for (let i = 0; i < 2; i++) {
    const y = 270 + i * 40 + (i ? rowDy : 0);
    const rot: { rot?: Rot } = i ? { rot: [rowTilt, 245, y + 16] } : {};
    add({ k: "rect", x: 170, y, w: 150, h: 32, r: 10, fill: c.bg, op: 0.85, ...rot });
    add({ k: "circle", x: 188, y: y + 16, r: 9, fill: i ? c.positive : c.accent, op: 0.75, ...rot });
    add({ k: "rect", x: 204, y: y + 8, w: 60, h: 6, r: 3, fill: c.muted, op: 0.7, ...rot });
    add({ k: "rect", x: 204, y: y + 19, w: 38, h: 5, r: 2.5, fill: c.muted, op: 0.4, ...rot });
    add({ k: "rect", x: 282, y: y + 12, w: 28, h: 8, r: 4, fill: c.ink, op: 0.55, ...rot });
  }
  const slot = { x: 380, y: 306 }; // the centre of the tile's place
  const landed = span(m, BEAT.adjust[1] - 0.15, BEAT.adjust[1] + 0.1);
  add({ k: "rect", x: slot.x - 50, y: slot.y - 36, w: 100, h: 72, r: 10, stroke: c.accent, sw: 2.4, dash: "5 5", fill: "none", op: 0.6 * (1 - landed) });

  // The tile: it waits at the upper left of the window, beside him. He lifts it a little, then lowers it into its
  // place: it goes down first and sideways later, so it always stays below the window's top edge (his chest is behind
  // that edge) and never passes in front of him. It lands with a small squash.
  const [c0, c1] = BEAT.carry;
  const [j0, j1] = BEAT.adjust;
  const tileX = kf(m, [[c0, 262], [c0 + 0.15, 264], [c1, slot.x + 5], [j0, slot.x + 5], [j0 + 0.2, slot.x - 1.5], [j0 + 0.32, slot.x + 0.6], [j1, slot.x]]);
  const tileY = kf(m, [[BEAT.reach[1], 192], [c0, 187], [c0 + 0.45, 268], [c1, slot.y]]);
  const tileTilt = kf(m, [[0, -6], [BEAT.reach[1], -6], [c0, -8], [c0 + 0.42, 4], [c1, 6], [j0, 6], [j0 + 0.2, -1.8], [j0 + 0.32, 0.8], [j1, 0]]);
  const sq = kf(m, [[c1 - 0.04, 1], [c1 + 0.05, 0.9], [c1 + 0.15, 1.04], [c1 + 0.25, 0.99], [c1 + 0.32, 1]]);
  const sx = 1 + (1 - sq) * 0.6;
  const tw = 100 * sx;
  const th = 72 * sq;
  const bottom = tileY + 36;
  const tileRot: Rot = [tileTilt, tileX, tileY];
  add({ k: "rect", x: tileX - tw / 2, y: bottom - th, w: tw, h: th, r: 10, fill: c.bg, stroke: c.accent, sw: 2.4, rot: tileRot });
  const tb = [18, 30, 24, 40];
  for (let i = 0; i < 4; i++) add({ k: "rect", x: tileX - 34 * sx + i * 18 * sx, y: bottom - 12 * sq - tb[i]! * sq, w: 11 * sx, h: tb[i]! * sq, r: 3, fill: c.accent, op: 0.45 + i * 0.18, rot: tileRot });
  // where his hands hold it: just inside the two top corners (turned with the tile)
  const onTile = (dx: number, dy: number): Pt => {
    const r = rad(tileTilt);
    const x = dx * sx;
    const y = dy;
    return [tileX + x * Math.cos(r) - y * Math.sin(r), tileY + x * Math.sin(r) + y * Math.cos(r)];
  };
  const gripL = onTile(-40, 36 - th + 3);
  const gripR = onTile(40, 36 - th + 3);

  // His arms. The left one (on the picture) waves: its pose comes from angles (upper arm, forearm), the forearm swings
  // about the elbow and the hand follows the forearm a moment later. In between it reaches for the tile, holds it,
  // and swings back up by the outside. The right one rests on the window's edge, holds the tile, and rests again.
  const TOP_ARM = { l1: 64, l2: 62, r: [10.5, 8.2, 6.3], skin: SKIN_TOP, sleeve: shirt, sleeveShade: shirtShade, sleeveTo: 0.48 } as const;
  const fore = (q: number) =>
    kf(q, [[0, -86], [0.14, -74], [0.3, -104], [0.46, -76], [0.62, -101], [0.77, -82], [0.9, -90], [3.4, -84], [3.55, -102], [3.72, -74], [3.89, -100], [4.06, -78], [4.25, -95], [4.45, -86], [4.7, -89], [5.4, -89]]);
  const upper = (q: number) => kf(q, [[0, -172], [0.9, -172], [3.35, -160], [3.5, -176], [3.7, -172], [4.7, -173], [5.4, -173]]) + 0.14 * (fore(q - 0.04) + 88);
  const raised = (q: number): Pt => {
    const s: Pt = [327 + leanX(q), 126 + leanY(q)];
    const e: Pt = [s[0] + Math.cos(rad(upper(q))) * TOP_ARM.l1, s[1] + Math.sin(rad(upper(q))) * TOP_ARM.l1];
    return [e[0] + Math.cos(rad(fore(q))) * TOP_ARM.l2, e[1] + Math.sin(rad(fore(q))) * TOP_ARM.l2];
  };
  const [r0, r1] = BEAT.release;
  let leftTarget: Pt;
  if (m < BEAT.reach[0]) leftTarget = raised(m);
  else if (m < BEAT.reach[1]) leftTarget = lerpPt(raised(BEAT.reach[0]), gripL, span(m, BEAT.reach[0], BEAT.reach[1]));
  else if (m < r0) leftTarget = gripL;
  else if (m < r1) {
    const from = gripL;
    const to = raised(r1);
    leftTarget = kfPt(m, [[r0, from[0], from[1]], [r0 + 0.1, from[0] - 6, from[1] - 10], [r0 + 0.3, 248 + gx, 146 + gy], [r1, to[0], to[1]]]);
  } else leftTarget = raised(m);
  const leftHolds = m >= BEAT.reach[1] - 0.05 && m < r0 + 0.06;
  // right hand: rest on the ledge → tile → rest
  const rest: Pt = [400 + gx * 0.5, 154];
  const toGrip = span(m, BEAT.join[0], BEAT.join[1]);
  const fromGrip = kf(m, [[r0, 0], [r0 + 0.3, 1.06], [r0 + 0.45, 1]]);
  const rightTarget = m < r0 ? lerpPt(rest, gripR, toGrip) : lerpPt(gripR, rest, fromGrip);
  const rightHolds = m >= BEAT.join[1] - 0.04 && m < r0 + 0.04;
  const left = arm(SL, leftTarget, { ...TOP_ARM, bend: -1 });
  const right = arm(SR, rightTarget, { ...TOP_ARM, bend: -1 });
  if (leftHolds) gripHand(frameAt(left.w, left.fa + rad(-30), -1, HAND), SKIN_TOP);
  else {
    // the hand lags behind the forearm and swings past it (follow-through), opened a little wider when it waves
    const lagged = rad(fore(m - 0.07) - fore(m)) * 1.5;
    const waving = m < BEAT.reach[0] + 0.1 || m > r0 + 0.3;
    const handAng = left.fa + (waving ? lagged + rad(4) : rad(-15));
    openHand(frameAt(left.w, handAng, 1, HAND), SKIN_TOP, waving ? 1.15 : 0.7);
  }
  // the watch on the waving wrist
  const wa = left.fa;
  const wp = lerpPt(left.e, left.w, 0.86);
  fillPath(capsule([wp[0] - Math.cos(wa) * 3.5, wp[1] - Math.sin(wa) * 3.5], [wp[0] + Math.cos(wa) * 3.5, wp[1] + Math.sin(wa) * 3.5], 7.6, 7.4), HAIR_BLACK);
  add({ k: "circle", x: wp[0] - Math.sin(wa) * 6.5, y: wp[1] + Math.cos(wa) * 6.5, r: 3.6, fill: GOLD });
  if (rightHolds) gripHand(frameAt(right.w, right.fa + rad(25), 1, HAND), SKIN_TOP);
  else gripHand(frameAt(right.w, right.fa + rad(-35), 1, HAND), SKIN_TOP);

  // The check mark pops up in the corner of the window.
  const pop = clamp((m - BEAT.check) / 0.45);
  if (pop > 0) {
    const s = backOut(pop);
    const [cx, cy] = [430, 182];
    add({ k: "circle", x: cx, y: cy, r: 15 * s, fill: c.positive });
    add({ k: "path", d: `M${f1(cx - 6.5 * s)} ${f1(cy + 0.5 * s)} L${f1(cx - 2 * s)} ${f1(cy + 5 * s)} L${f1(cx + 7 * s)} ${f1(cy - 5.5 * s)}`, stroke: "#ffffff", sw: 3.4, cap: "round", fill: "none" });
    const ring = clamp((m - BEAT.check) / 0.8);
    if (ring < 1) add({ k: "circle", x: cx, y: cy, r: 15 + 26 * ring, stroke: c.positive, sw: 3, fill: "none", op: (1 - ring) * 0.7 });
  }

  // ── The woman (bottom left): a notebook in her far hand. She watches the tile, then sees that one block of the list
  // stands crooked, reaches over with her free hand and pushes it straight, and then ticks a box in her notebook with a
  // pen. Her body leans into the work, her head follows it a moment later.
  const [w0, w1] = BEAT.write;
  const bodyX = kf(m, [[0, 0], [f0, 0], [f0 + 0.5, 4], [f1_, 2.5], [w0, 1], [w1, 0.5], [MAIN, 0.5]]);
  const bodyY = kf(m, [[0, 0], [f0, 0], [f0 + 0.4, -2], [f1_, -1], [w0, 0.5], [w1, 0], [MAIN, 0]]);
  const wHeadX = kf(m - 0.1, [[0, 0], [f0, 0], [f0 + 0.5, 5], [f1_, 3], [w0, 1], [w1, 1], [MAIN, 1]]);
  const wHeadY = kf(m - 0.1, [[0, 0], [f0, 0], [f0 + 0.4, -1], [f1_, 0], [w0, 3], [w1, 3], [MAIN, 3]]);
  // she follows the tile with her eyes (chin up), looks down at the list when it lands, then at the notebook
  const tiltW = kf(m - 0.12, [[0, -2], [0.9, -3], [1.5, -8], [2.1, -9], [2.7, -5], [3.05, 3], [3.9, 4], [4.15, 9], [5.2, 9], [MAIN, 8]]);
  const womanRot: Rot = [tiltW, 106 + wHeadX, 374 + wHeadY];
  const WOMAN_ARM = { l1: 54, l2: 50, r: [10.5, 8.8, 7.2], skin: SKIN_WOMAN, sleeve: shirtLight, sleeveShade: shirtLightShade, sleeveTo: 0.55 } as const;
  const wNear: Pt = [146 + bodyX, 412 + bodyY];
  const wFar: Pt = [64 + bodyX * 0.6, 414 + bodyY];
  fillPath(capsule([106 + wHeadX, 362 + wHeadY], [105 + bodyX, 398 + bodyY], 9.5, 10.5), SKIN_WOMAN);
  fillPath(blob([[97 + wHeadX, 368 + wHeadY], [115 + wHeadX, 368 + wHeadY], [114 + bodyX, 380 + bodyY], [99 + bodyX, 382 + bodyY]]), shadeOf(SKIN_WOMAN));
  fillPath(blob([[46, 520], [48 + bodyX, 470 + bodyY], [52 + bodyX, 430 + bodyY], [60 + bodyX, 410 + bodyY], [80 + bodyX, 397 + bodyY], [105 + bodyX, 393 + bodyY], [130 + bodyX, 396 + bodyY], [150 + bodyX, 408 + bodyY], [158 + bodyX, 432 + bodyY], [160 + bodyX, 470 + bodyY], [162, 520]]), shirtLight);
  fillPath(blob([[52 + bodyX, 440 + bodyY], [60 + bodyX, 414 + bodyY], [72 + bodyX, 404 + bodyY], [76 + bodyX, 440 + bodyY], [72, 520], [48, 520]]), shirtLightShade);
  fillPath(`M${P([94 + bodyX, 392 + bodyY])} Q${P([105 + bodyX, 412 + bodyY])} ${P([117 + bodyX, 392 + bodyY])}Z`, SKIN_WOMAN);
  head({
    at: [108 + wHeadX, 344 + wHeadY],
    dir: 1,
    cam: GAZE.woman(m),
    skin: SKIN_WOMAN,
    rot: womanRot,
    blinkAt: [6.3, 1.9],
    ear: false,
    brow: HAIR_BLACK,
    glasses: true,
    hairBack: (H) => fillPath(blob([[-31, 30], [-34, 6], [-30, -20], [-12, -36], [10, -37], [26, -28], [20, 10], [2, 32], [-14, 36]].map(([x, y]) => H(x!, y!))), HAIR_BLACK, womanRot),
    hair: (H) => {
      fillPath(blob([[-32, 26], [-33, 2], [-28, -22], [-12, -36], [8, -37], [24, -30], [31, -17], [29, -9], [20, -12], [9, -14], [0, -12], [-5, -5], [-6, 8], [-3, 24], [-9, 31], [-22, 31]].map(([x, y]) => H(x!, y!))), HAIR_BLACK, womanRot);
      line(curve([H(-20, -26), H(-6, -32), H(10, -31)]), HAIR_BLACK_LIGHT, 2.2, womanRot);
      line(curve([H(-26, -6), H(-24, 10), H(-20, 24)]), HAIR_BLACK_LIGHT, 2, womanRot);
    },
  });

  // The notebook, held at her chest by her far hand. The arm comes from below and ends at the notebook's lower corner
  // (the hand is drawn over the notebook), so nothing passes through it.
  const NB: Pt = [112 + bodyX * 0.8, 447 + bodyY * 0.8];
  const nbAng = rad(-8);
  const nb = (dx: number, dy: number): Pt => [NB[0] + dx * Math.cos(nbAng) - dy * Math.sin(nbAng), NB[1] + dx * Math.sin(nbAng) + dy * Math.cos(nbAng)];
  const nbRot: Rot = [-8, NB[0], NB[1]];
  const holdArm = arm(wFar, nb(-29, 22), { ...WOMAN_ARM, bend: 1, sleeveTo: 0.6 });
  const PAPER = "#fbf8f1";
  const ruled = mixColor(PAPER, c.accent, 0.35);
  add({ k: "rect", x: NB[0] - 25, y: NB[1] - 31, w: 50, h: 62, r: 6, fill: c.accent, rot: nbRot });
  add({ k: "rect", x: NB[0] - 22, y: NB[1] - 29, w: 45, h: 58, r: 4, fill: PAPER, rot: nbRot });
  for (let i = 0; i < 4; i++) add({ k: "circle", x: NB[0] - 14 + i * 9.4, y: NB[1] - 29, r: 2.4, fill: c.ink, rot: nbRot });
  for (const [by, wd] of [[-17, 26], [-4, 20], [10, 24]] as const) {
    add({ k: "rect", x: NB[0] + 9, y: NB[1] + by - 4, w: 8, h: 8, r: 2, stroke: ruled, sw: 1.4, fill: "none", rot: nbRot });
    add({ k: "rect", x: NB[0] - 17, y: NB[1] + by - 1.2, w: wd - 6, h: 2.4, r: 1.2, fill: ruled, rot: nbRot });
  }
  // the tick, drawn stroke by stroke as the pen moves
  const T1 = nb(9.5, 10.5);
  const T2 = nb(12.5, 14);
  const T3 = nb(19, 5.5);
  const stroke1 = clamp((m - (w0 + 0.2)) / 0.25);
  const stroke2 = clamp((m - (w0 + 0.45)) / 0.3);
  if (stroke1 > 0) {
    const e1 = lerpPt(T1, T2, stroke1);
    const e2 = lerpPt(T2, T3, stroke2);
    line(`M${P(T1)} L${P(e1)}${stroke2 > 0 ? ` L${P(e2)}` : ""}`, c.positive, 2.8);
  }
  gripHand(frameAt(holdArm.w, holdArm.fa + rad(-28), 1, HAND), SKIN_WOMAN);

  // Her free hand: down at her side → up to the crooked block, pushes it straight → back down to the notebook, ticks
  // a box, and lifts the pen. While it writes the pen tip is exactly where the ink goes.
  const penOff: Pt = [30, -9];
  const hover = nb(8, -2);
  const lift = nb(14, -8);
  const tipAt = (q: number): Pt =>
    q < w0 + 0.2 ? lerpPt(hover, T1, span(q, w0, w0 + 0.2)) : q < w0 + 0.45 ? lerpPt(T1, T2, clamp((q - (w0 + 0.2)) / 0.25)) : q < w0 + 0.75 ? lerpPt(T2, T3, clamp((q - (w0 + 0.45)) / 0.3)) : lerpPt(T3, lift, span(q, w0 + 0.75, w0 + 1.0));
  const plus = (q: Pt): Pt => [q[0] + penOff[0], q[1] + penOff[1]];
  const nearHold: Pt = [172 + bodyX, 498 + bodyY]; // at first this arm hangs at her side
  const nearTarget: Pt =
    m < w0
      ? kfPt(m, [[0, nearHold[0], nearHold[1]], [f0, nearHold[0], nearHold[1]], [f0 + 0.3, 196, 396], [f0 + 0.45, 199, 380], [f0 + 0.6, 200, 371], [f0 + 0.75, 200, 376], [f0 + 0.9, 196, 388], [w0, ...plus(hover)]])
      : plus(tipAt(m));
  // the elbow hangs down and out while the hand holds the notebook or writes, and turns round once the arm reaches up
  const nearBend = kf(m, [[0, -1], [f0, -1], [f0 + 0.3, 1], [f0 + 0.85, 1], [w0 - 0.05, -1]]);
  const near = arm(wNear, nearTarget, { ...WOMAN_ARM, bend: nearBend });
  if (m < f0 + 1.0) openHand(frameAt(near.w, near.fa + rad(-14), 1, HAND), SKIN_WOMAN, 0.9);
  else {
    const toTip = angleOf(near.w, tipAt(m));
    const tip = tipAt(m);
    const penDir: Pt = [Math.cos(toTip), Math.sin(toTip)];
    gripHand(frameAt(near.w, toTip, 1, HAND), SKIN_WOMAN);
    // the pen lies between her fingers: its end sticks out behind the hand, its tip is at the paper
    const back: Pt = [near.w[0] + penDir[0] * 6, near.w[1] + penDir[1] * 6];
    line(`M${P([back[0] - penDir[0] * 8, back[1] - penDir[1] * 8])} L${P(tip)}`, c.ink, 3.4);
    line(`M${P(lerpPt(back, tip, 0.55))} L${P(tip)}`, c.accent, 3.4);
  }

  // ── The man at the bottom right: curly hair, a white collar. He raises a thumbs up (a small dip first, then up,
  // past the pose and back), nods, and wiggles the thumb.
  const [u0, u1] = BEAT.thumb;
  const riseY = kf(m, [[u0, 0], [u0 + 0.12, 2], [u0 + 0.45, -3], [u1, -1.5]]);
  const nod = kf(m, [[u1 - 0.2, 0], [u1 - 0.05, -8], [u1 + 0.12, 3], [u1 + 0.27, -2], [u1 + 0.4, 0]]);
  const mHeadY = kf(m - 0.06, [[u0, 0], [u0 + 0.12, 2], [u0 + 0.45, -3], [u1, -1.5]]);
  // while the man on top works he follows the tile with his head (chin up: the tile is above him) and nods a little when
  // it sits right
  const watch = kf(m - 0.1, [[0, 0], [0.9, 0], [1.5, 7], [2.1, 10], [2.5, 9], [2.65, 2], [2.8, 9], [3.0, 3], [3.3, 0], [MAIN, 0]]);
  const manRot: Rot = [nod + watch, 494, 378 + mHeadY];
  const MAN_ARM = { l1: 56, l2: 60, bend: -1, r: [11.5, 9, 7], skin: SKIN_MAN, sleeve: shirt, sleeveShade: shirtShade, sleeveTo: 1.22 } as const;
  fillPath(capsule([494, 362 + mHeadY], [494, 398 + riseY], 10.5, 11.5), SKIN_MAN);
  fillPath(blob([[483, 368 + mHeadY], [505, 368 + mHeadY], [504, 380 + riseY], [486, 382 + riseY]]), shadeOf(SKIN_MAN));
  fillPath(blob([[434, 520], [440, 442 + riseY], [452, 410 + riseY], [472, 395 + riseY], [494, 391 + riseY], [518, 395 + riseY], [538, 408 + riseY], [548, 438 + riseY], [552, 520]]), shirt);
  fillPath(blob([[520, 400 + riseY], [538, 410 + riseY], [548, 440 + riseY], [552, 520], [528, 520], [526, 450 + riseY]]), shirtShade);
  fillPath(`M${P([478, 392 + riseY])} L${P([494, 420 + riseY])} L${P([510, 392 + riseY])}Z`, shirtShade);
  fillPath(`M${P([474, 390 + riseY])} L${P([492, 386 + riseY])} L${P([494, 410 + riseY])} L${P([482, 404 + riseY])}Z M${P([514, 390 + riseY])} L${P([496, 386 + riseY])} L${P([494, 410 + riseY])} L${P([506, 404 + riseY])}Z`, "#ffffff");
  head({
    at: [492, 346 + mHeadY],
    dir: -1,
    cam: GAZE.man(m),
    skin: SKIN_MAN,
    rot: manRot,
    blinkAt: [5.1, 3.1],
    ear: true,
    brow: HAIR_BLACK,
    hair: (H) => {
      let d = blob([[-27, 8], [-29, -10], [-20, -28], [-2, -35], [16, -32], [27, -20], [24, -14], [12, -18], [0, -15], [-10, -8], [-15, 4], [-20, 10]].map(([x, y]) => H(x!, y!)));
      const curls: [number, number, number][] = [[-25, -4, 7], [-24, -17, 8], [-15, -28, 8.5], [-2, -33, 8.5], [11, -32, 8], [22, -25, 7], [-28, 6, 6], [5, -22, 6], [-8, -20, 7]];
      for (const [x, y, r] of curls) d += circ(H(x, y), r);
      fillPath(d, HAIR_BLACK, manRot);
      line(curve([H(-18, -28), H(-12, -31), H(-6, -29)]), HAIR_BLACK_LIGHT, 1.8, manRot);
      line(curve([H(4, -34), H(10, -36), H(15, -33)]), HAIR_BLACK_LIGHT, 1.8, manRot);
    },
  });
  const fist = kfPt(m, [[0, 430, 530], [u0, 430, 530], [u0 + 0.12, 434, 536], [u0 + 0.45, 425, 400], [u0 + 0.57, 424, 393], [u1, 424, 398]]);
  const wristBend = kf(m - 0.04, [[u0, 30], [u0 + 0.45, -12], [u0 + 0.6, 6], [u1, 0]]);
  const wiggle = kf(m, [[u1, 0], [u1 + 0.12, -16], [u1 + 0.24, 10], [u1 + 0.36, -12], [u1 + 0.48, 6], [u1 + 0.6, 0]]);
  const thumbArm = arm([456, 414 + riseY], [fist[0], fist[1] + riseY], MAN_ARM);
  thumbUp(frameAt(thumbArm.w, thumbArm.fa + rad(wristBend), 1, HAND), SKIN_MAN, rad(-4 + wiggle));
  return out;
}
