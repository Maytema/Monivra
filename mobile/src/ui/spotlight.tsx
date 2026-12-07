// Shows where a thing is (js/ui/spotlight.js): the rows of the operations just saved or looked for sit in a
// thin accent outline with a soft tint that fades out, once. Rows wear `Spot`; whoever scrolls the list to
// them reads `useSpotlit`.
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Animated, Easing, StyleSheet } from "react-native";
import Svg, { Rect } from "react-native-svg";
import { usePalette } from "./app-context.tsx";
import { mix } from "./theme.ts";

// How long the highlight lasts.
const SPOT_MS = 2600;
const NONE: readonly string[] = [];
let lit: readonly string[] = NONE;
let turn = 0;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));
const publish = () => listeners.forEach((l) => l());

export function spotlight(ids: readonly string[]): void {
  lit = [...ids];
  const mine = ++turn;
  publish();
  setTimeout(() => {
    if (mine !== turn) return;
    lit = NONE;
    publish();
  }, SPOT_MS);
}

// The operations that are lit now (for the one who scrolls to them).
export const useSpotlit = (): readonly string[] => useSyncExternalStore(subscribe, () => lit);

const AnimatedRect = Animated.createAnimatedComponent(Rect);
const SWEEP_MS = 1800;
const RADIUS = 16;

// As in the first application: the tint and outline come in within a tenth of the time, stay until 70 %, and fade out; the row
// lifts by a hair meanwhile, and a bright arc runs once around the outline.
function Glow({ reach, progress }: { reach: number; progress: Animated.Value }) {
  const p = usePalette();
  const [size, setSize] = useState({ w: 0, h: 0 });
  const run = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    run.setValue(0);
    Animated.timing(run, { toValue: 1, duration: SWEEP_MS, easing: Easing.inOut(Easing.quad), useNativeDriver: false }).start();
  }, [run]);
  const opacity = progress.interpolate({ inputRange: [0, 0.1, 0.7, 1], outputRange: [0, 1, 1, 0] });
  const { w, h } = size;
  const perimeter = Math.max(1, 2 * (w + h) - (8 - 2 * Math.PI) * RADIUS);
  const offset = run.interpolate({ inputRange: [0, 1], outputRange: [0, -perimeter] });
  const arcOpacity = run.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 1, 0] });
  return (
    <Animated.View
      pointerEvents="none"
      onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      style={{ position: "absolute", top: 0, bottom: -reach, left: -9, right: -9, borderRadius: RADIUS, borderWidth: 1.5, borderColor: mix(p.accent, p.bg, 0.3), backgroundColor: mix(p.accent, p.bg, 0.06), opacity, elevation: 2 }}
    >
      {w > 0 ? (
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: arcOpacity, margin: -1.5 }]}>
          <Svg width={w} height={h}>
            {[
              [0.34, 0.35],
              [0.14, 1],
            ].map(([part, strength], i) => (
              <AnimatedRect
                key={i}
                x={1.5}
                y={1.5}
                width={Math.max(0, w - 3)}
                height={Math.max(0, h - 3)}
                rx={RADIUS}
                fill="none"
                stroke={p.accent}
                strokeOpacity={strength}
                strokeWidth={2}
                strokeLinecap="round"
                strokeDasharray={[perimeter * (part ?? 0.1), perimeter]}
                strokeDashoffset={offset}
              />
            ))}
          </Svg>
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

export function Spot({ id, reach = 0, children }: { id: string; reach?: number; children: ReactNode }) {
  const on = useSyncExternalStore(subscribe, () => lit.includes(id));
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!on) return;
    progress.setValue(0);
    Animated.timing(progress, { toValue: 1, duration: SPOT_MS, easing: Easing.linear, useNativeDriver: true }).start();
  }, [on, progress]);
  const scale = progress.interpolate({ inputRange: [0, 0.1, 0.7, 1], outputRange: [1, 1.012, 1.012, 1] });
  return (
    <Animated.View style={{ transform: [{ scale: on ? scale : 1 }] }}>
      {on ? <Glow reach={reach} progress={progress} /> : null}
      {children}
    </Animated.View>
  );
}
