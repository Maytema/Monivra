import assert from "node:assert/strict";
import { test } from "node:test";
import { underlineStart } from "../src/ui/underline.ts";

// The underline of the tabs is placed by underlineStart and moved by −x / width × tabWidth, where x = (origin − scroll page) × width.
// Wherever the finger is, it must be under scroll page × tabWidth, whichever page the deck is laid around.
test("the underline follows the scroll position from the settled page", () => {
  const tabWidth = 120;
  for (const origin of [0, 1, 2]) {
    for (let open = 0; open < 3; open++) {
      const settled = open - origin;
      for (const scrollPage of [open - 1, open - 0.5, open, open + 0.4, open + 1]) {
        if (scrollPage < 0 || scrollPage > 2) continue;
        const x = (origin - scrollPage);
        const at = underlineStart(open, settled, tabWidth) + -x * tabWidth;
        assert.equal(at, scrollPage * tabWidth);
      }
    }
  }
});
