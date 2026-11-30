// When the Add button shows its name and when it shrinks to the plus, from the scroll offset of the list under it.
// The button folds after the list has gone 24 px down from the highest point it was at, and opens again after the list has come 12 px back up from the
// lowest point it reached, or at once near the top (under 8 px). A list that wobbles around one offset changes nothing (the rule of one threshold
// folded and opened the button at every pass of 12 px, each time starting its animation over).
export const FOLD_AFTER = 24;
export const OPEN_AFTER = 12;
export const TOP = 8;

export interface FabTrack {
  collapsed: boolean;
  // The extreme point of the way being gone: the highest point while the button is open (the fold is counted from it), the lowest while it is folded.
  ref: number;
}

export const fabStart: FabTrack = { collapsed: false, ref: 0 };

export function trackFab(s: FabTrack, y: number): FabTrack {
  if (y < TOP) return { collapsed: false, ref: y };
  if (!s.collapsed) {
    const ref = Math.min(s.ref, y);
    return y - ref > FOLD_AFTER ? { collapsed: true, ref: y } : { collapsed: false, ref };
  }
  const ref = Math.max(s.ref, y);
  return ref - y > OPEN_AFTER ? { collapsed: false, ref: y } : { collapsed: true, ref };
}

// A list that has just become the one in front (the deck moved to its page) shows the button as its own offset says.
export const fabAt = (y: number): FabTrack => ({ collapsed: y >= FOLD_AFTER, ref: y });
