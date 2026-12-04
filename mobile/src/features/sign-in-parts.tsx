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
}

// The label sits in the field; when the field is touched or filled it rises onto the border line.
export function FloatField({ label, value, onChange, icon, placeholder, secret = false, error = false, keyboard, onSubmit, returnKey, autoFocus, editable = true, inputRef }: FieldProps) {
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
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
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
