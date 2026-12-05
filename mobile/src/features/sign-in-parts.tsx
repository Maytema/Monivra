// The small pieces of the sign-in screens: the animated step, the shake of a wrong field, the field whose label
// rises onto the border, the password field with its eye, and the "G" of Google.
import { useEffect, useRef, useState, type ComponentRef, type ReactNode, type Ref } from "react";
import { Animated, Easing, Text, TextInput, View, type KeyboardTypeOptions } from "react-native";
import Svg, { Path } from "react-native-svg";
import { Pressable } from "../ui/pressable.tsx";
import { usePalette, useT } from "../ui/app-context.tsx";
import { Icon } from "../ui/kit.tsx";

// A step slides in from the side it came from (`dir` 1: forward, -1: back) and fades in. Native driver: no redraw.
export function Stage({ id, dir, children }: { id: string; dir: 1 | -1; children: ReactNode }) {
  const a = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    a.setValue(0);
    Animated.timing(a, { toValue: 1, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [id, a]);
  return <Animated.View style={{ opacity: a, transform: [{ translateX: a.interpolate({ inputRange: [0, 1], outputRange: [28 * dir, 0] }) }] }}>{children}</Animated.View>;
}

// A short sideways shake: `tick` changes each time something went wrong.
export function Shake({ tick, children }: { tick: number; children: ReactNode }) {
  const x = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (tick === 0) return;
    Animated.sequence([-9, 9, -6, 6, 0].map((v) => Animated.timing(x, { toValue: v, duration: 55, useNativeDriver: true }))).start();
  }, [tick, x]);
  return <Animated.View style={{ transform: [{ translateX: x }] }}>{children}</Animated.View>;
}

interface FieldProps {
  label: string;
  value: string;
  onChange: (v: string) => void;
  icon: "mail" | "lock";
  placeholder?: string;
  secret?: boolean;
  error?: boolean;
  keyboard?: KeyboardTypeOptions;
  onSubmit?: () => void;
  returnKey?: "next" | "done" | "send";
  autoFocus?: boolean;
  editable?: boolean;
  inputRef?: Ref<ComponentRef<typeof TextInput>>;
  onFocusChange?: (focused: boolean) => void;
}

// The label sits in the field; when the field is touched or filled it rises onto the border line.
export function FloatField({ label, value, onChange, icon, placeholder, secret = false, error = false, keyboard, onSubmit, returnKey, autoFocus, editable = true, inputRef, onFocusChange }: FieldProps) {
  const p = usePalette();
  const t = useT();
  const [focus, setFocus] = useState(false);
  const [shown, setShown] = useState(false);
  const lift = focus || value.length > 0;
  const a = useRef(new Animated.Value(lift ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(a, { toValue: lift ? 1 : 0, duration: 150, easing: Easing.out(Easing.quad), useNativeDriver: false }).start();
  }, [lift, a]);
  const tone = error ? p.negative : focus ? p.accent : p.line;
  return (
    <View style={{ height: 60, borderRadius: 14, borderWidth: focus ? 2 : 1.5, borderColor: tone, backgroundColor: p.bg, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: focus ? 13 : 14.5 }}>
      <Icon name={icon} size={22} color={error ? p.negative : focus ? p.accent : p.muted} />
      <Animated.Text
        pointerEvents="none"
        style={{
          position: "absolute",
          left: a.interpolate({ inputRange: [0, 1], outputRange: [50, 12] }),
          top: a.interpolate({ inputRange: [0, 1], outputRange: [18, -10] }),
          fontSize: a.interpolate({ inputRange: [0, 1], outputRange: [16, 12.5] }),
          color: error ? p.negative : focus ? p.accentInk : p.muted,
          backgroundColor: p.bg,
          paddingHorizontal: a.interpolate({ inputRange: [0, 1], outputRange: [0, 5] }),
        }}
      >
        {t.t(label)}
      </Animated.Text>
      <TextInput
        ref={inputRef}
        value={value}
        onChangeText={onChange}
        onFocus={() => (setFocus(true), onFocusChange?.(true))}
        onBlur={() => (setFocus(false), onFocusChange?.(false))}
        placeholder={focus && placeholder ? placeholder : undefined}
        placeholderTextColor={p.muted}
        secureTextEntry={secret && !shown}
        keyboardType={keyboard}
        autoCapitalize="none"
        autoCorrect={false}
        autoFocus={autoFocus}
        editable={editable}
        returnKeyType={returnKey}
        onSubmitEditing={onSubmit}
        accessibilityLabel={t.t(label)}
        style={{ flex: 1, fontSize: 16, color: p.ink, paddingVertical: 0 }}
      />
      {secret ? (
        <Pressable accessibilityRole="button" accessibilityLabel={t.t(shown ? "Hide password" : "Show password")} onPress={() => setShown((v) => !v)} hitSlop={10}>
          <Icon name={shown ? "eyeOpen" : "eye"} size={22} color={p.muted} />
        </Pressable>
      ) : null}
    </View>
  );
}

// The coloured "G" of Google, drawn in code (four arcs); the brand colours do not follow the theme.
export function GoogleG() {
  return (
    <Svg width={20} height={20} viewBox="0 0 48 48">
      <Path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" />
      <Path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.2 5.5-4.7 7.2l7.3 5.7c4.3-4 6.7-9.9 6.7-17.4z" />
      <Path fill="#FBBC05" d="M10.5 28.7a14.5 14.5 0 0 1 0-9.4l-7.9-6.1a24 24 0 0 0 0 21.6l7.9-6.1z" />
      <Path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.3-5.7c-2 1.4-4.6 2.3-8.6 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" />
    </Svg>
  );
}

// A line under a field: a hint (muted) or a problem (red), with its icon.
export function Note({ text, bad = false, good = false }: { text: string; bad?: boolean; good?: boolean }) {
  const p = usePalette();
  const color = bad ? p.negative : good ? p.positive : p.muted;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 9, marginHorizontal: 4 }}>
      <Icon name={bad ? "info" : good ? "check" : "lock"} size={15} color={color} />
      <Text style={{ color, fontSize: 13.5, flex: 1 }}>{text}</Text>
    </View>
  );
}

// Waves from the badge: three rings grow and fade one after another, twice, and then everything is still.
export function Pulse({ size }: { size: number }) {
  const p = usePalette();
  const rings = useRef([0, 1, 2].map(() => new Animated.Value(0))).current;
  useEffect(() => {
    const runs = rings.map((v, i) => Animated.sequence([Animated.delay(i * 330), Animated.loop(Animated.timing(v, { toValue: 1, duration: 1500, easing: Easing.out(Easing.quad), useNativeDriver: true }), { iterations: 2 })]));
    const all = Animated.parallel(runs);
    all.start();
    return () => all.stop();
  }, [rings]);
  return (
    <View pointerEvents="none" style={{ position: "absolute", width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      {rings.map((v, i) => (
        <Animated.View key={i} style={{ position: "absolute", width: size, height: size, borderRadius: size / 2, borderWidth: 2, borderColor: p.accent, opacity: v.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.35, 0] }), transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1.5] }) }] }} />
      ))}
    </View>
  );
}

// "#rrggbb" with an alpha: a see-through colour.
const withAlpha = (color: string, alpha: number): string => (/^#[0-9a-f]{6}$/i.test(color) ? color + Math.round(alpha * 255).toString(16).padStart(2, "0") : color);

// The main button of a form: an outline in the colour of the application on a soft tint, the same as the Google button of the first step.
export function SoftButton({ label, onPress, busy = false }: { label: string; onPress: () => void; busy?: boolean }) {
  const p = usePalette();
  const t = useT();
  return (
    <Pressable accessibilityRole="button" disabled={busy} onPress={onPress} style={({ pressed }) => ({ height: 54, borderRadius: 27, borderWidth: 1.5, borderColor: p.accent, backgroundColor: p.soft, alignItems: "center", justifyContent: "center", opacity: pressed || busy ? 0.7 : 1 })}>
      <Text style={{ color: p.ink, fontSize: 16, fontWeight: "600" }}>{t.t(label)}</Text>
    </Pressable>
  );
}

// What makes a password stronger: a small see-through card that floats above the password field while it is being typed in (below it the keyboard, the repeat field and the button are in the way),
// quiet and narrower than the field so what is behind it still shows. A strip of three fills (yellow, then green) as the
// lines get their checks. Only the length is required.
export function PasswordHint({ value, visible }: { value: string; visible: boolean }) {
  const p = usePalette();
  const t = useT();
  const fade = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(fade, { toValue: visible ? 1 : 0, duration: 160, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  }, [visible, fade]);
  const rules: [string, boolean][] = [
    ["At least 6 characters", value.length >= 6],
    ["At least one capital letter", /[A-ZА-ЯЁ]/.test(value)],
    ["At least one digit or symbol", /[^A-Za-zА-Яа-яЁё]/.test(value)],
  ];
  const met = rules.filter(([, ok]) => ok).length;
  const tone = met === rules.length ? p.positive : "#e6a817";
  return (
    <Animated.View
      pointerEvents="none"
      style={{ position: "absolute", left: 0, width: "74%", bottom: "100%", zIndex: 20, opacity: fade, transform: [{ translateY: fade.interpolate({ inputRange: [0, 1], outputRange: [4, -6] }) }], borderRadius: 14, borderWidth: 1, borderColor: withAlpha(p.line, 0.8), backgroundColor: withAlpha(p.bg, 0.82), paddingVertical: 10, paddingHorizontal: 12, gap: 6 }}
    >
      <View style={{ flexDirection: "row", gap: 4, marginBottom: 2 }}>
        {rules.map(([label], i) => (
          <View key={label} style={{ flex: 1, height: 3, borderRadius: 2, backgroundColor: i < met ? tone : withAlpha(p.line, 0.9) }} />
        ))}
      </View>
      {rules.map(([label, ok]) => (
        <View key={label} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View style={{ width: 15, height: 15, borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: ok ? p.positive : "transparent", borderWidth: ok ? 0 : 1.3, borderColor: p.line }}>
            {ok ? <Icon name="check" size={10} color="#ffffff" /> : null}
          </View>
          <Text style={{ color: ok ? p.positive : p.muted, fontSize: 12.5 }}>{t.t(label)}</Text>
        </View>
      ))}
    </Animated.View>
  );
}
