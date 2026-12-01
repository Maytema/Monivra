// Where the underline of the tabs starts (before the pager's offset `x` moves it): `index` is the tab that is open, `settled` the deck's
// settled move count (ui/pager-motion.ts). Pure, so a test can hold it to the finger.
export const underlineStart = (index: number, settled: number, tabWidth: number): number => (index - settled) * tabWidth;
