// The glyph map of the icon font is written by the build (prebuild), after the types are checked.
declare module "*.glyphmap.json" {
  const glyphMap: import("react-native-nano-icons").NanoGlyphMapInput;
  export default glyphMap;
}
