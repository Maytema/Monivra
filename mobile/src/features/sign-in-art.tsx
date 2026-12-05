// The two badges of the sign-in screens, each drawn as it arrives: the profile (a ring is drawn, a disc fills it, the person
// appears) and the question (a pale disc, a dark dot that grows into a ring with the mark). Soft waves run behind both.
import { useEffect, useRef } from "react";
import { Animated, Easing, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { usePalette } from "../ui/app-context.tsx";
import { Icon } from "../ui/kit.tsx";
import { Pulse } from "./sign-in-parts.tsx";

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

export function ProfileBadge({ size }: { size: number }) {
  const p = usePalette();
  const draw = useRef(new Animated.Value(0)).current;
  const fill = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const run = Animated.sequence([
      Animated.timing(draw, { toValue: 1, duration: 520, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
      Animated.timing(fill, { toValue: 1, duration: 380, easing: Easing.out(Easing.back(1.4)), useNativeDriver: false }),
    ]);
    run.start();
    return () => run.stop();
  }, [draw, fill]);
  const stroke = 5;
  const r = (size - stroke) / 2;
  const length = 2 * Math.PI * r;
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Pulse size={size} />
      <Svg width={size} height={size} style={{ position: "absolute", transform: [{ rotate: "-90deg" }] }}>
        <AnimatedCircle cx={size / 2} cy={size / 2} r={r} stroke={p.accent} strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={`${length} ${length}`} strokeDashoffset={draw.interpolate({ inputRange: [0, 1], outputRange: [length, 0] })} />
      </Svg>
      <Animated.View style={{ width: size - 16, height: size - 16, borderRadius: (size - 16) / 2, backgroundColor: p.accent, alignItems: "center", justifyContent: "center", opacity: fill, transform: [{ scale: fill.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }] }}>
        <Svg width={size * 0.5} height={size * 0.5} viewBox="0 0 24 24">
          <Circle cx={12} cy={7.8} r={4.3} fill={p.onAccent} />
          <Path d="M3.2 21.2c0-4.6 3.6-7.6 8.8-7.6s8.8 3 8.8 7.6c0 .5-.4.8-.9.8H4.1c-.5 0-.9-.3-.9-.8z" fill={p.onAccent} />
        </Svg>
      </Animated.View>
    </View>
  );
}

export function QuestionBadge({ size }: { size: number }) {
  const p = usePalette();
  const halo = useRef(new Animated.Value(0)).current;
  const dot = useRef(new Animated.Value(0)).current;
  const mark = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const run = Animated.sequence([
      Animated.timing(halo, { toValue: 1, duration: 300, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(dot, { toValue: 1, duration: 420, easing: Easing.out(Easing.back(1.3)), useNativeDriver: true }),
      Animated.timing(mark, { toValue: 1, duration: 200, useNativeDriver: true }),
    ]);
    run.start();
    return () => run.stop();
  }, [halo, dot, mark]);
  const ink = p.dark ? "#f3f0fa" : "#14102a";
  const inner = size * 0.74;
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Pulse size={size} />
      <Animated.View style={{ position: "absolute", width: size, height: size, borderRadius: size / 2, backgroundColor: p.tint, opacity: halo, transform: [{ scale: halo }] }} />
      <Animated.View style={{ width: inner, height: inner, borderRadius: inner / 2, backgroundColor: ink, alignItems: "center", justifyContent: "center", transform: [{ scale: dot.interpolate({ inputRange: [0, 1], outputRange: [0.12, 1] }) }] }}>
        <Animated.View style={{ opacity: mark }}>
          <Icon name="help" size={inner * 0.62} color={p.dark ? "#14102a" : "#ffffff"} />
        </Animated.View>
      </Animated.View>
    </View>
  );
}
