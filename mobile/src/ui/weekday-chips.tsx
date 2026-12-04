// Seven round chips to choose days of the week, two letters each, the week starting where the person set it.
import { Text, View } from "react-native";
import { Pressable } from "./pressable.tsx";
import { useLedger, usePalette, useT } from "./app-context.tsx";

export const weekdayLetters = (label: string): string => (label.slice(0, 2).charAt(0).toUpperCase() + label.slice(1, 2));

export function WeekdayChips({ value, onChange }: { value: readonly number[]; onChange: (days: number[]) => void }) {
  const p = usePalette();
  const t = useT();
  const weekStart = useLedger().settings.weekStart;
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
      {Array.from({ length: 7 }, (_, i) => (weekStart + i) % 7).map((day) => {
        const on = value.includes(day);
        return (
          <Pressable
            key={day}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            accessibilityLabel={t.weekday(day)}
            onPress={() => onChange(on ? value.filter((n) => n !== day) : [...value, day])}
            style={{ width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: on ? p.accent : "transparent", borderWidth: 1, borderColor: on ? p.accent : p.line }}
          >
            <Text style={{ color: on ? p.onAccent : p.ink, fontSize: 14, fontWeight: on ? "600" : "400" }}>{weekdayLetters(t.weekday(day, "short"))}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
