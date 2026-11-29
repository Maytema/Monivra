// The glyph map of the icon font is written by the build (prebuild), after the types are checked.
declare module "*.glyphmap.json" {
  const glyphMap: Record<string, number>;
  export default glyphMap;
}
