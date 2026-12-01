// What the deck of pages (period-deck.tsx) tells what moves with its pages (the period bar's title, the underline of the tabs): the offset of
// the pages, and the retention offset rows use inside it.
import { createContext, useContext } from "react";
import type { SharedValue } from "react-native-reanimated";

// Where the pages are: `x` is the offset of the row of pages in px, and the page in the middle at rest is at
// x = -base × width. `base` counts the moves made (+1 to the next page, -1 to the previous one). Whatever moves
// with the pages (the period titles, the underline of the tabs) places itself by `base` in React and follows `x`
// on the native side: the offset after a move is −width × (number of the move), so nothing has to be put back.
export interface PagerMotion {
  x: SharedValue<number>;
  // The moves made as of the page nearest to the scroll view (it follows the finger: what is drawn is laid around it).
  base: number;
  // The moves made as of the page the deck has settled on. The underline of the tabs is placed from this one: it moves by `x` from the
  // settled page, so a base that follows the scroll view moved it by a whole tab in the middle of a swipe.
  settled: number;
  width: number;
}

export const PagerContext = createContext<PagerMotion | null>(null);
// Whether the page that reads this is the one in front of the deck (the others are drawn at its sides, ready for a swipe).
export const CurrentPageContext = createContext(true);
export const usePagerMotion = (): PagerMotion | null => useContext(PagerContext);

// After a swipe moved the pages with the native driver, the layout the touch system measures for a row still
// holds the place the page ended at, not where it was put back: a press then looks "moved out of the row" at
// its first touch move and is cancelled (no long press). Rows inside a pager are pressed with this retention
// offset, so a long press survives; scrolling and swiping still take the touch away through the responders.
export const WIDE_RETENTION = { top: 24, bottom: 24, left: 24, right: 24 } as const;
