// Lab only: one SVG file per icon of src/ui/icon-paths.ts (24x24 grid, round line of 1.7 units, the heavy ones 3.8), for react-native-nano-icons.
// Usage: node scripts/gen-icon-svgs.mjs   (writes assets/icons/app/<name>.svg)
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
const text = readFileSync(new URL("../src/ui/icon-paths.ts", import.meta.url), "utf8");
const block = (name) => {
  const start = text.indexOf(`export const ${name}`);
  const end = text.indexOf("};", start);
  const out = {};
  for (const m of text.slice(start, end).matchAll(/^\s+([A-Za-z0-9_]+):\s*"([^"]*)"/gm)) out[m[1]] = m[2];
  return out;
};
const icons = block("ICONS");
const fills = block("ICON_FILLS");
const dir = new URL("../assets/icons/app/", import.meta.url);
mkdirSync(dir, { recursive: true });
let n = 0;
for (const [name, d] of Object.entries(icons)) {
  const heavy = name === "more" || name === "apps";
  const extra = fills[name] ? `<path d="${fills[name]}" fill="currentColor" stroke="none"/>` : "";
  writeFileSync(new URL(`${name}.svg`, dir), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="${heavy ? 3.8 : 1.7}" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/>${extra}</svg>\n`);
  n++;
}
console.log(`${n} icons`);
