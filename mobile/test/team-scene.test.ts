import assert from "node:assert/strict";
import { test } from "node:test";
import { AMBIENT, frame, GAZE, MAIN, type SceneColors, type Shape } from "../src/features/team-scene.ts";

const colors: SceneColors = { ink: "#252127", bg: "#fdfafd", soft: "#f3e1f6", muted: "#6f6873", accent: "#a000b8", onAccent: "#ffffff", positive: "#45bd96" };
const people = (shapes: Shape[]) => shapes.filter((s) => !s.amb);

test("team scene: the story is short, and it stops: after MAIN only the ambient shapes move", () => {
  assert.ok(MAIN >= 3 && MAIN <= 6, "the story lasts a few seconds");
  assert.deepEqual(people(frame(MAIN, colors)), people(frame(MAIN + 7.3, colors, 100)));
  assert.notDeepEqual(people(frame(1, colors)), people(frame(2, colors)));
  assert.notDeepEqual(frame(MAIN + 1, colors), frame(MAIN + 4, colors), "the small things go on moving");
});

test("team scene: the ambient motion joins its own start, so it can run for ever", () => {
  assert.deepEqual(frame(MAIN, colors, 3), frame(MAIN, colors, 3 + AMBIENT));
});

test("team scene: every number is finite and the shapes are drawn in a stable count at any moment", () => {
  for (let i = 0; i < (MAIN + 6) * 30; i++) {
    const shapes = frame(i / 30, colors);
    assert.ok(shapes.length > 80 && shapes.length < 220, `shapes at ${i / 30}s: ${shapes.length}`);
    for (const s of shapes) assert.ok(!/NaN|Infinity|null/.test(JSON.stringify(s)), `bad number in ${JSON.stringify(s)}`);
  }
});

test("team scene: the story happens in order (the tile is carried, lands, then the check mark appears)", () => {
  const check = (t: number) => frame(t, colors).some((s) => s.k === "path" && s.stroke === "#ffffff");
  const dashedSlot = (t: number) => frame(t, colors).some((s) => s.k === "rect" && s.dash === "5 5" && (s.op ?? 0) > 0.1);
  assert.equal(dashedSlot(0.3), true);
  assert.equal(dashedSlot(MAIN), false);
  assert.equal(check(1), false);
  assert.equal(check(MAIN), true);
});

test("team scene: the man on top looks at the viewer while he waves and at the tile while he works; the man below looks at the viewer for his thumbs up", () => {
  assert.equal(GAZE.top(0.3), 1);
  assert.equal(GAZE.top(MAIN), 1);
  assert.equal(GAZE.top(1.8), 0);
  assert.equal(GAZE.man(1), 0);
  assert.equal(GAZE.man(MAIN), 1);
  assert.equal(GAZE.woman(MAIN), 0, "not everybody looks at the viewer");
});
