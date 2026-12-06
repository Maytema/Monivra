// The one square check box of the application (the style of the budget's category list): a rounded square, empty when off,
// filled in the theme colour with a tick when on.
import { View } from "react-native";
import { usePalette } from "./app-context.tsx";
import { Icon } from "./kit.tsx";

export function Checkbox({ on }: { on: boolean }) {
  const p = usePalette();
  return (
    <View style={{ width: 24, height: 24, borderRadius: 7, borderWidth: 2, borderColor: on ? p.accent : p.muted, backgroundColor: on ? p.accent : "transparent", alignItems: "center", justifyContent: "center" }}>
      {on ? <Icon name="check" size={16} color={p.onAccent} /> : null}
    </View>
  );
}
