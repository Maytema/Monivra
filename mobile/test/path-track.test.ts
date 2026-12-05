import { test } from "node:test";
import assert from "node:assert/strict";
import { numberTrack, pathTrack } from "../src/ui/path-track.ts";
import { NOTE_OUTLINE, NOTE_TIMES, RING_BACK, RING_FRAMES, RING_FRONT } from "../src/ui/budget-motion.ts";

const nums = (s: string) => (s.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);

test("a track holds the ends and blends the numbers between two strings", () => {
  const track = pathTrack([0, 100], ["M0 0L10 20Z", "M10 0L20 40Z"]);
  assert.equal(track(-5), "M0 0L10 20Z");
  assert.equal(track(100), "M10 0L20 40Z");
  assert.equal(track(50), "M5 0L15 30Z");
  assert.equal(track(25), "M2.5 0L12.5 25Z");
});

test("the Budgets tracks equal a plain linear blend of the recorded frames (to the rounding of 0.01)", () => {
  const times = RING_FRAMES.map((r) => r[0]!);
  for (const [t, list] of [[NOTE_TIMES, NOTE_OUTLINE], [times, RING_BACK], [times, RING_FRONT]] as const) {
    const track = pathTrack(t, list);
    for (const i of [0, 3, 11, t.length - 2]) {
      const mid = (t[i]! + t[i + 1]!) / 2;
      const a = nums(list[i]!), b = nums(list[i + 1]!), got = nums(track(mid));
      assert.equal(got.length, a.length);
      got.forEach((v, k) => assert.ok(Math.abs(v - (a[k]! + b[k]!) / 2) <= 0.0051, `${i}/${k}`));
    }
  }
  const width = numberTrack(times, RING_FRAMES.map((r) => r[4]!));
  assert.equal(width(times[5]!), RING_FRAMES[5]![4]);
});

import { trackAt, trackData } from "../src/ui/path-track.ts";
import { ringArcs } from "../src/ui/budget-ring.ts";

test("the UI-thread track gives the same path as the plain one, and holds the ends", () => {
  const data = trackData(NOTE_TIMES, NOTE_OUTLINE);
  const track = pathTrack(NOTE_TIMES, NOTE_OUTLINE);
  for (const t of [0, NOTE_TIMES[0]!, 150, 777, NOTE_TIMES[20]! + 7, NOTE_TIMES[NOTE_TIMES.length - 1]!, 99999]) {
    const a = nums(trackAt(data, t)), b = nums(track(t));
    assert.equal(a.length, b.length);
    a.forEach((v, k) => assert.ok(Math.abs(v - b[k]!) <= 0.0101, `${t}/${k}`));
  }
});

test("the ring's runs are angles that never jump from one frame to the next, so no piece of ring slides across the picture (a run may grow out of nothing in one step: the ring reaching the note)", () => {
  const { times, rows } = ringArcs();
  assert.equal(rows.length, times.length);
  rows.forEach((row, i) => {
    assert.ok(row[1]! >= row[0]! && row[3]! >= row[2]!, `frame ${i}: a run ends before it starts`);
    if (i) row.forEach((v, k) => assert.ok(Math.abs(v - rows[i - 1]![k]!) <= 130, `frame ${i} column ${k} jumps by ${Math.abs(v - rows[i - 1]![k]!).toFixed(0)}`));
  });
});

import { smoothNote } from "../src/ui/budget-note.ts";

test("the cleaned note outline has the same structure and never moves a point far from the recorded one", () => {
  const cleaned = smoothNote(NOTE_OUTLINE);
  assert.equal(cleaned.length, NOTE_OUTLINE.length);
  cleaned.forEach((path, i) => {
    const a = nums(NOTE_OUTLINE[i]!), b = nums(path);
    assert.equal(b.length, a.length);
    assert.equal(path.replace(/-?\d+(?:\.\d+)?/g, "#"), NOTE_OUTLINE[i]!.replace(/-?\d+(?:\.\d+)?/g, "#"));
    for (let k = 0; k < a.length; k += 2) assert.ok(Math.hypot(a[k]! - b[k]!, a[k + 1]! - b[k + 1]!) <= 16, `frame ${i} point ${k / 2}`);
  });
});

test("the cleaned outline has no hook at the ends of an edge (the last step does not turn back against the edge's own direction)", () => {
  const cleaned = smoothNote(NOTE_OUTLINE);
  let worst = 0;
  for (const path of cleaned) {
    const n = nums(path);
    const at = (i: number) => [n[2 * i]!, n[2 * i + 1]!] as const;
    for (const [from, to, step] of [[0, 4, 1], [40, 36, -1], [41, 45, 1], [81, 77, -1]] as const) {
      const d = (i: number, j: number) => [at(j)[0] - at(i)[0], at(j)[1] - at(i)[1]] as const;
      const whole = d(from, to), first = d(from, from + step);
      const cos = (whole[0] * first[0] + whole[1] * first[1]) / (Math.hypot(...whole) * Math.hypot(...first) || 1);
      worst = Math.max(worst, Math.acos(Math.min(1, Math.max(-1, cos))) * 180 / Math.PI);
    }
  }
  assert.ok(worst < 40, `the first step at a corner is ${worst.toFixed(0)} degrees off the edge's direction`);
});
