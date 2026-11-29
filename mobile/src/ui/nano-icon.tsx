// Lab only: the icons of the application as a font made from assets/icons/app/*.svg by react-native-nano-icons at build time
// (the Expo plugin in app.config.ts writes assets/icons/nanoicons/app.ttf and app.glyphmap.json before the bundle is made).
import { createNanoIconSet } from "react-native-nano-icons";
import glyphMap from "../../assets/icons/nanoicons/app.glyphmap.json";

export const NanoIcon = createNanoIconSet(glyphMap);
export const NANO_NAMES: Record<string, unknown> = glyphMap as unknown as Record<string, unknown>;
