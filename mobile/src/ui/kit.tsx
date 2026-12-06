// Reusable pieces of every screen, built only from the theme tokens.
import type { ReactNode } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View, type ColorValue, type NativeScrollEvent, type NativeSyntheticEvent, type StyleProp, type ViewStyle } from "react-native";
import { Pressable } from "./pressable.tsx";
import Svg, { Path } from "react-native-svg";
import { ICON_DIM, ICON_FILLS, ICONS } from "./icon-paths.ts";
import { useRevealFocusedField } from "./keyboard.tsx";
import { usePalette, useT } from "./app-context.tsx";
import { font, radius, space } from "./theme.ts";

export function Icon({ name, size = 22, color, filled = false }: { name: string; size?: number; color?: ColorValue; filled?: boolean }) {
  const p = usePalette();
  const heavy = name === "more" || name === "apps";
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? (color ?? p.ink) : "none"} stroke={color ?? p.ink} strokeWidth={heavy ? 3.8 : 1.7} strokeLinecap="round" strokeLinejoin="round">
      <Path d={ICONS[name] ?? ICONS.wallet ?? ""} />
      {ICON_DIM[name] ? <Path d={ICON_DIM[name]} strokeWidth={1.1} strokeOpacity={0.5} /> : null}
      {ICON_FILLS[name] ? <Path d={ICON_FILLS[name]} fill={color ?? p.ink} /> : null}
    </Svg>
  );
}

// A page. The stack (app/_layout.tsx) keeps every page above the system's bottom bar and the tab
// bar carries the inset itself, so a page adds none.
// `bar`: the scroll bar; the pages that swipe and the More menu have none (components.css: .swipe-page > .content
// and .more-menu set scrollbar-width: none).
export function Screen({ children, scroll = true, padded = true, scrollEnabled = true, onScroll, bar = true, pinned }: { pinned?: ReactNode; children: ReactNode; scroll?: boolean; padded?: boolean; scrollEnabled?: boolean; onScroll?: (e: NativeSyntheticEvent<NativeScrollEvent>) => void; bar?: boolean }) {
  const p = usePalette();
  const style = { flex: 1, backgroundColor: p.bg };
  const content = { padding: padded ? space.l : 0, gap: space.m };
  const reveal = useRevealFocusedField();
  // `pinned` stays above the scrolling part (the switch Expenses / Incomes does not scroll away with the tiles).
  return scroll ? (
    <>
    {pinned}
    <ScrollView ref={reveal.ref} style={style} scrollEnabled={scrollEnabled} onScroll={(e) => (reveal.onScroll(e), onScroll?.(e))} scrollEventThrottle={32} contentContainerStyle={content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={bar}>
      {children}
    </ScrollView>
    </>
  ) : (
    <View style={[style, content]}>{children}</View>
  );
}

export function Title({ children }: { children: ReactNode }) {
  const p = usePalette();
  return <Text style={{ color: p.ink, fontSize: font.title, fontWeight: "600" }}>{children}</Text>;
}

export function Label({ children, muted = true }: { children: ReactNode; muted?: boolean }) {
  const p = usePalette();
  return <Text style={{ color: muted ? p.muted : p.ink, fontSize: font.small }}>{children}</Text>;
}

export function Body({ children, color, bold = false, size = font.body }: { children: ReactNode; color?: string; bold?: boolean; size?: number }) {
  const p = usePalette();
  return <Text style={{ color: color ?? p.ink, fontSize: size, fontWeight: bold ? "600" : "400" }}>{children}</Text>;
}

export function Card({ children, style, onPress }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void }) {
  const p = usePalette();
  const box = [{ backgroundColor: p.sheet, borderRadius: radius.l, padding: space.l, gap: space.s }, style];
  return onPress ? (
    <Pressable onPress={onPress} style={({ pressed }) => [...box, pressed && { opacity: 0.7 }]}>
      {children}
    </Pressable>
  ) : (
    <View style={box}>{children}</View>
  );
}

export function Button({ label, onPress, kind = "primary", disabled = false, busy = false }: { label: string; onPress: () => void; kind?: "primary" | "outline" | "danger" | "text"; disabled?: boolean; busy?: boolean }) {
  const p = usePalette();
  const t = useT();
  const bg = kind === "primary" ? p.accent : kind === "danger" ? p.negative : "transparent";
  const fg = kind === "primary" ? p.onAccent : kind === "danger" ? "#ffffff" : p.accentInk;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        { backgroundColor: bg, borderRadius: radius.pill, paddingVertical: 17, paddingHorizontal: space.xl, alignItems: "center" },
        kind === "outline" && { borderWidth: 1, borderColor: p.accent },
        (pressed || disabled) && { opacity: disabled ? 0.4 : 0.75 },
      ]}
    >
      {/* While the action runs (`busy`) a small spinner covers the label, which stays in place (hidden), so the button keeps its size. */}
      <Text style={{ color: fg, fontSize: 17, fontWeight: "500", opacity: busy ? 0 : 1 }}>{t.t(label)}</Text>
      {busy ? (
        <View pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator size="small" color={fg} />
        </View>
      ) : null}
    </Pressable>
  );
}

// A row: icon/badge on the left, text in the middle, value on the right.
export function Row({ left, title, subtitle, right, onPress, onLongPress, selected = false }: { left?: ReactNode; title: string; subtitle?: string; right?: ReactNode; onPress?: () => void; onLongPress?: () => void; selected?: boolean }) {
  const p = usePalette();
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} disabled={!onPress && !onLongPress} style={[styles.row, selected && { backgroundColor: p.soft }]}>
      {left}
      <View style={{ flex: 1 }}>
        <Text style={{ color: p.ink, fontSize: font.body }} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={{ color: p.muted, fontSize: font.small }} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right}
    </Pressable>
  );
}

export function Money({ text, value, size = font.body }: { text: string; value: number; size?: number }) {
  const p = usePalette();
  return <Text style={{ color: value > 0 ? p.positiveInk : value < 0 ? p.negativeInk : p.muted, fontSize: size, fontWeight: "600" }}>{text}</Text>;
}

// The mark of a radio row: a ring, with a dot inside while it is chosen.
export function RadioMark({ on }: { on: boolean }) {
  const p = usePalette();
  return (
    <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: on ? p.accent : p.muted, alignItems: "center", justifyContent: "center" }}>
      {on ? <View style={{ width: 11, height: 11, borderRadius: 6, backgroundColor: p.accent }} /> : null}
    </View>
  );
}

export function Field({ label, value, onChange, placeholder, multiline = false, keyboard = "default" }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; multiline?: boolean; keyboard?: "default" | "decimal-pad" | "numeric" }) {
  const p = usePalette();
  const t = useT();
  return (
    <View style={{ gap: 4 }}>
      <Label>{t.t(label)}</Label>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder ? t.t(placeholder) : ""}
        placeholderTextColor={p.muted}
        multiline={multiline}
        keyboardType={keyboard}
        style={{ borderWidth: 1, borderColor: p.line, borderRadius: radius.m, paddingHorizontal: space.l, paddingVertical: 11, color: p.ink, fontSize: font.body }}
      />
    </View>
  );
}


export function Toggle({ label, value, onChange, hint }: { label: string; value: boolean; onChange: (v: boolean) => void; hint?: string }) {
  const p = usePalette();
  const t = useT();
  return (
    <Pressable onPress={() => onChange(!value)} style={{ flexDirection: "row", alignItems: "center", gap: space.m, paddingVertical: space.s }}>
      <View style={{ flex: 1 }}>
        <Body>{t.t(label)}</Body>
        {hint ? <Label>{t.t(hint)}</Label> : null}
      </View>
      <View style={{ width: 46, height: 28, borderRadius: 14, backgroundColor: value ? p.accent : p.line, padding: 3, alignItems: value ? "flex-end" : "flex-start" }}>
        <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: "#ffffff" }} />
      </View>
    </Pressable>
  );
}

export function Empty({ text }: { text: string }) {
  const p = usePalette();
  const t = useT();
  return <Text style={{ color: p.muted, textAlign: "center", paddingVertical: space.xl }}>{t.t(text)}</Text>;
}


const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space.m, paddingVertical: 10, paddingHorizontal: space.s, borderRadius: radius.m },
});
