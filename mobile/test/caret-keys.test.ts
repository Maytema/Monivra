// Typing at a caret: a digit goes where the caret stands, a backspace removes the character before it, and at the end it is the plain keypad.
import { test } from "node:test";
import assert from "node:assert/strict";
import { typeKey, typeKeyAt } from "../src/domain/money.ts";

test("at the end it works as the plain keypad", () => {
  for (const key of ["5", ".", "⌫", "0"]) {
    const plain = typeKey("3.52", key);
    assert.deepEqual(typeKeyAt("3.52", key, 4), { expr: plain, caret: plain.length });
  }
});

test("a wrong digit in the middle is replaced where it is: 3520 → 3420", () => {
  let state = typeKeyAt("3520", "⌫", 2); // the caret after the 5
  assert.deepEqual(state, { expr: "320", caret: 1 });
  state = typeKeyAt(state.expr, "4", state.caret);
  assert.deepEqual(state, { expr: "3420", caret: 2 });
});

test("a backspace at the start keeps the text; clearing leaves a zero", () => {
  assert.deepEqual(typeKeyAt("12", "⌫", 0), { expr: "12", caret: 0 });
  assert.deepEqual(typeKeyAt("7", "⌫", 1), { expr: "0", caret: 1 });
  assert.deepEqual(typeKeyAt("3520", "C", 2), { expr: "0", caret: 1 });
});

test("one dot in a number, also in the middle", () => {
  assert.deepEqual(typeKeyAt("3.52", ".", 1), { expr: "3.52", caret: 1 });
  assert.deepEqual(typeKeyAt("352", ".", 1), { expr: "3.52", caret: 2 });
  assert.deepEqual(typeKeyAt("3+52", ".", 2), { expr: "3+.52".replace("+.", "+0."), caret: 4 });
});
