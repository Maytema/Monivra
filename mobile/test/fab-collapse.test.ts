import assert from "node:assert/strict";
import { test } from "node:test";
import { fabAt, fabStart, trackFab, type FabTrack } from "../src/ui/fab-collapse.ts";

const run = (ys: number[], from: FabTrack = fabStart): boolean[] => {
  let s = from;
  return ys.map((y) => ((s = trackFab(s, y)), s.collapsed));
};

test("the button folds after 24 px down and opens near the top", () => {
  assert.deepEqual(run([0, 5, 10, 24, 25, 30, 40]), [false, false, false, false, false, true, true]);
  assert.deepEqual(run([40, 60, 30, 9, 7, 0], { collapsed: true, ref: 40 }), [true, true, false, false, false, false]);
});

test("a list that wobbles around one offset does not change the button", () => {
  assert.deepEqual(run([11, 13, 11, 13, 12, 14, 10]), [false, false, false, false, false, false, false]);
  assert.deepEqual(run([100, 103, 98, 104, 99, 101], { collapsed: true, ref: 100 }), [true, true, true, true, true, true]);
});

test("a short pull back up does not open the folded button, a pull of 12 px does", () => {
  assert.deepEqual(run([200, 210, 205, 199, 197]), [true, true, true, true, false]);
  assert.deepEqual(run([60, 100, 90, 87], { collapsed: true, ref: 60 }), [true, true, true, false]);
});

test("the list that becomes the one in front sets the button by its own offset", () => {
  assert.equal(fabAt(0).collapsed, false);
  assert.equal(fabAt(23).collapsed, false);
  assert.equal(fabAt(24).collapsed, true);
});
