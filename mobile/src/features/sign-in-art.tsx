// The badge of the sign-in screens and of the profile, drawn as it arrives: a ring is drawn, a disc fills it, the sign
// appears (a person for the profile, a question mark for "Do you have an account?"); then a thin ring shows around and
// a few small specks drift inside it, slowly and in no order, like balloons in a closed room. Soft waves run behind.
// Both badges are one picture with a different sign, so they are the same size and move the same way.
import { useEffect, useRef } from "react";
import { Animated, Easing, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { usePalette } from "../ui/app-context.tsx";
import { Icon } from "../ui/kit.tsx";
import { Pulse } from "./sign-in-parts.tsx";

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

// The specks: their size and how pale they are.
const SPECKS: readonly (readonly [number, number])[] = [
  [3.2, 0.85], [2.2, 0.55], [2.8, 0.7], [1.8, 0.5], [3.6, 0.8], [2.4, 0.6], [2, 0.45],
];
const SPECK_SPEED = 6; // pixels a second: slow enough not to draw the eye

// One speck wanders between the badge and the thin ring: each move is a short step along the ring (so the line never
// cuts across the badge) to a new distance from the centre, slow at both ends of the step. It keeps its way round
// mostly, and turns back now and then, as if it touched a wall.
function Speck({ radius, pale, from, to, centre, seed }: { radius: number; pale: number; from: number; to: number; centre: number; seed: number }) {
  const p = usePalette();
  const place = useRef(new Animated.ValueXY()).current;
  useEffect(() => {
    let live = true;
    let rand = seed;
    const next = () => ((rand = (rand * 16807) % 2147483647), rand / 2147483647);
    let angle = next() * Math.PI * 2;
    let distance = from + next() * (to - from);
    let way = next() < 0.5 ? 1 : -1;
    place.setValue({ x: distance * Math.cos(angle), y: distance * Math.sin(angle) });
    const move = () => {
      if (!live) return;
      if (next() < 0.3) way = -way;
      const turn = (0.08 + next() * 0.28) * way;
      const toward = from + next() * (to - from);
      const x0 = distance * Math.cos(angle);
      const y0 = distance * Math.sin(angle);
      angle += turn;
      distance = toward;
      const x = distance * Math.cos(angle);
      const y = distance * Math.sin(angle);
      const length = Math.hypot(x - x0, y - y0);
      Animated.timing(place, { toValue: { x, y }, duration: Math.max(2500, (length / SPECK_SPEED) * 1000), easing: Easing.inOut(Easing.sin), useNativeDriver: true }).start(({ finished }) => finished && move());
    };
    move();
    return () => {
      live = false;
      place.stopAnimation();
    };
  }, [place, from, to, seed]);
  return (
    <Animated.View
      style={{ position: "absolute", left: centre - radius, top: centre - radius, width: radius * 2, height: radius * 2, borderRadius: radius, backgroundColor: p.accent, opacity: pale, transform: place.getTranslateTransform() }}
    />
  );
}

function OrbitBadge({ size, sign }: { size: number; sign: "person" | "question" }) {
  const p = usePalette();
  const draw = useRef(new Animated.Value(0)).current;
  const fill = useRef(new Animated.Value(0)).current;
  const orbit = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const run = Animated.sequence([
      Animated.timing(draw, { toValue: 1, duration: 520, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
      Animated.timing(fill, { toValue: 1, duration: 380, easing: Easing.out(Easing.back(1.2)), useNativeDriver: true }),
      Animated.timing(orbit, { toValue: 1, duration: 600, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    ]);
    run.start();
    return () => run.stop();
  }, [draw, fill, orbit]);
  const stroke = 5;
  const r = (size - stroke) / 2;
  const length = 2 * Math.PI * r;
  const box = size * 1.32;
  const centre = box / 2;
  const outer = centre - 1.5;
  const from = size / 2 + 6;
  const to = outer - 4;
  return (
    <View style={{ width: box, height: box, alignItems: "center", justifyContent: "center" }}>
      <Pulse size={size} />
      <Animated.View pointerEvents="none" style={{ position: "absolute", width: box, height: box, opacity: orbit }}>
        <Svg width={box} height={box} style={{ position: "absolute" }}>
          <Circle cx={centre} cy={centre} r={outer} fill="none" stroke={p.accent} strokeWidth={0.8} opacity={0.5} />
        </Svg>
        {SPECKS.map(([radius, pale], i) => (
          <Speck key={i} radius={radius / 2} pale={pale} from={from} to={to} centre={centre} seed={1234 + i * 7919} />
        ))}
      </Animated.View>
      <Svg width={size} height={size} style={{ position: "absolute", transform: [{ rotate: "-90deg" }] }}>
        <AnimatedCircle cx={size / 2} cy={size / 2} r={r} stroke={p.accent} strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={`${length} ${length}`} strokeDashoffset={draw.interpolate({ inputRange: [0, 1], outputRange: [length, 0] })} />
      </Svg>
      <Animated.View style={{ width: size - 16, height: size - 16, borderRadius: (size - 16) / 2, backgroundColor: p.accent, alignItems: "center", justifyContent: "center", opacity: fill, transform: [{ scale: fill.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }] }}>
        {sign === "person" ? (
          <Svg width={size * 0.5} height={size * 0.5} viewBox="0 0 24 24">
            <Circle cx={12} cy={7.8} r={4.3} fill={p.onAccent} />
            <Path d="M3.2 21.2c0-4.6 3.6-7.6 8.8-7.6s8.8 3 8.8 7.6c0 .5-.4.8-.9.8H4.1c-.5 0-.9-.3-.9-.8z" fill={p.onAccent} />
          </Svg>
        ) : (
          <Icon name="help" size={size * 0.5} color={p.onAccent} />
        )}
      </Animated.View>
    </View>
  );
}

export const ProfileBadge = ({ size }: { size: number }) => <OrbitBadge size={size} sign="person" />;
export const QuestionBadge = ({ size }: { size: number }) => <OrbitBadge size={size} sign="question" />;
