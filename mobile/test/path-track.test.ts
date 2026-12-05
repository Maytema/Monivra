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
import { RING_ARC_ROWS, RING_ARC_TIMES } from "../src/ui/budget-ribbon.ts";
import { build } from "../scripts/gen-budget-ribbon.ts";
import { readFileSync } from "node:fs";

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
  const times = RING_ARC_TIMES, rows = RING_ARC_ROWS;
  assert.equal(rows.length, times.length);
  rows.forEach((row, i) => {
    assert.ok(row[1]! >= row[0]! && row[3]! >= row[2]!, `frame ${i}: a run ends before it starts`);
    if (i) row.forEach((v, k) => assert.ok(Math.abs(v - rows[i - 1]![k]!) <= 130, `frame ${i} column ${k} jumps by ${Math.abs(v - rows[i - 1]![k]!).toFixed(0)}`));
  });
});

import { ribbon } from "../src/ui/budget-note.ts";
import { NOTE_MARKS } from "../src/ui/budget-motion.ts";

test("the note ribbon keeps the structure of the recorded paths, so frames still blend by number", () => {
  const made = ribbon(NOTE_OUTLINE, NOTE_MARKS);
  const shape = (s: string) => s.replace(/-?\d+(?:\.\d+)?/g, "#");
  assert.equal(made.outline.length, NOTE_OUTLINE.length);
  assert.equal(made.marks.length, NOTE_MARKS.length);
  made.outline.forEach((p, i) => assert.equal(shape(p), shape(NOTE_OUTLINE[i]!)));
  made.marks.forEach((p, i) => assert.equal(shape(p), shape(NOTE_MARKS[i]!)));
});

test("the note ribbon has one width and square-cut ends of the same direction in every frame (no stretched corner)", () => {
  const made = ribbon(NOTE_OUTLINE, NOTE_MARKS);
  const angles: number[] = [];
  for (const path of made.outline) {
    const n = nums(path);
    for (let i = 0; i < 41; i++) {
      const dx = n[2 * i]! - n[2 * (81 - i)]!, dy = n[2 * i + 1]! - n[2 * (81 - i) + 1]!;
      assert.ok(Math.abs(Math.hypot(dx, dy) - 131.7) < 0.6, "the width changes");
      angles.push((Math.atan2(dy, dx) * 180) / Math.PI);
    }
  }
  assert.ok(Math.max(...angles) - Math.min(...angles) < 0.5, "the ends are not parallel");
});

test("the note ribbon stays near the recorded outline where the recording was good (the median distance is small)", () => {
  const made = ribbon(NOTE_OUTLINE, NOTE_MARKS);
  const distances: number[] = [];
  made.outline.forEach((path, f) => {
    const a = nums(path), b = nums(NOTE_OUTLINE[f]!);
    for (let k = 0; k < a.length; k += 2) distances.push(Math.hypot(a[k]! - b[k]!, a[k + 1]! - b[k + 1]!));
  });
  distances.sort((x, y) => x - y);
  assert.ok(distances[Math.floor(distances.length / 2)]! < 3, `median ${distances[Math.floor(distances.length / 2)]}`);
  assert.ok(distances[Math.floor(distances.length * 0.99)]! < 25, "a point is far from the recording");
});

test("src/ui/budget-ribbon.ts is up to date with ui/budget-motion.ts (run: node scripts/gen-budget-ribbon.ts)", () => {
  assert.equal(readFileSync(new URL("../src/ui/budget-ribbon.ts", import.meta.url), "utf8"), build());
});
