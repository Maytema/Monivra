// A typed text with a caret that blinks and can be put between any two characters by a tap (the amount of the keypads):
// a tap on the left half of a character puts the caret before it, on the right half after it. Every character is a small
// touch target of its own, so a mistake in the middle of a number is corrected where it is, not by erasing everything after it.
import { useEffect, useRef } from "react";
import { Animated, Easing, Text, View } from "react-native";
import { Pressable } from "./pressable.tsx";
import { usePalette } from "./app-context.tsx";

export function CaretText({ text, caret, onCaret, size, color, blink = true }: { text: string; caret: number | null; onCaret: (at: number) => void; size: number; color: string; blink?: boolean }) {
  const p = usePalette();
  const opacity = useRef(new Animated.Value(1)).current;
  const widths = useRef<number[]>([]);
  // The caret blinks a few times after the person touched the text (a tap, a key) and then stays lit: a light that never stops would keep
  // the screen from ever being idle (the emulator test cannot read a screen that moves all the time), and it stands still on opening.
  const touched = useRef(false);
  useEffect(() => {
    opacity.setValue(1);
    if (!touched.current) {
      touched.current = true;
      return;
    }
    if (caret === null || !blink) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0, duration: 1, delay: 520, easing: Easing.linear, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: 1, delay: 520, easing: Easing.linear, useNativeDriver: true }),
      ]),
      { iterations: 3 },
    );
    loop.start();
    return () => loop.stop();
  }, [caret, blink, opacity, text]);
  const chars = Array.from(text);
  const bar = (
    <View key="caret" pointerEvents="none" style={{ width: 0, height: size * 1.25, justifyContent: "center" }}>
      <Animated.View style={{ position: "absolute", left: -1, width: 2, height: size * 1.1, borderRadius: 1, backgroundColor: p.accent, opacity }} />
    </View>
  );
  const row: React.ReactNode[] = [];
  chars.forEach((ch, i) => {
    if (caret === i) row.push(bar);
    row.push(
      <Pressable
        key={`c${i}`}
        accessibilityRole="button"
        accessibilityLabel={ch}
        hitSlop={{ top: 14, bottom: 14 }}
        onLayout={(e) => {
          widths.current[i] = e.nativeEvent.layout.width;
        }}
        onPress={(e) => onCaret(e.nativeEvent.locationX < (widths.current[i] ?? size * 0.55) / 2 ? i : i + 1)}
      >
        <Text style={{ color, fontSize: size, lineHeight: Math.round(size * 1.3), fontVariant: ["tabular-nums"] }}>{ch}</Text>
      </Pressable>,
    );
  });
  if (caret !== null && caret >= chars.length) row.push(bar);
  return <View style={{ flexDirection: "row", alignItems: "center" }}>{row}</View>;
}
