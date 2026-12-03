// The picture of the About page: a team around one window of the app, drawn as vector layers and animated as one
// short story (team-scene.ts). It plays once in about four seconds and the people stop in the last pose; after that
// only the small things go on moving, slowly (gears, dotted lines, specks, a blink). A tap plays the story again.
// Colours come from the palette, so it follows the accent and the dark theme. With "reduce motion" on, the finished
// picture is shown and nothing moves.
import { useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, View } from "react-native";
import Svg, { Circle, G, Path, Rect } from "react-native-svg";
import { Pressable } from "../ui/pressable.tsx";
import { usePalette } from "../ui/app-context.tsx";
import { frame, MAIN, VIEW, type Shape } from "./team-scene.ts";

const BUSY_MS = 33; // about 30 frames a second while the story plays
const CALM_MS = 66; // and half of that for the small things afterwards

export function AboutArt() {
  const p = usePalette();
  const colors = useMemo(() => ({ ink: p.ink, bg: p.bg, soft: p.soft, muted: p.muted, accent: p.accent, onAccent: p.onAccent, positive: p.positive }), [p]);
  const [still, setStill] = useState(false);
  const [time, setTime] = useState({ story: 0, clock: 0 });
  const replayAt = useRef(0); // the moment (on the running clock) when the story began
  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((on) => live && setStill(on));
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    if (still) return;
    const begin = Date.now();
    let last = 0;
    let handle = 0;
    const tick = () => {
      const now = Date.now();
      const clock = (now - begin) / 1000;
      const story = clock - replayAt.current;
      if (now - last >= (story < MAIN ? BUSY_MS : CALM_MS)) {
        last = now;
        setTime({ story, clock });
      }
      handle = requestAnimationFrame(tick);
    };
    handle = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(handle);
  }, [still]);

  const shapes = useMemo(() => (still ? frame(MAIN, colors) : frame(time.story, colors, time.clock)), [still, time, colors]);
  return (
    <Pressable onPress={() => (replayAt.current = time.clock)} accessibilityRole="none" style={{ width: "100%", maxWidth: 520, alignSelf: "center", aspectRatio: VIEW.w / VIEW.h }}>
      <View style={{ flex: 1 }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <Svg width="100%" height="100%" viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}`}>
          {shapes.map((s, i) => draw(s, i))}
        </Svg>
      </View>
    </Pressable>
  );
}

function draw(s: Shape, key: number) {
  const paint = { fill: s.fill, stroke: s.stroke, strokeWidth: s.sw, strokeLinecap: s.cap, strokeLinejoin: "round" as const, strokeDasharray: s.dash, strokeDashoffset: s.dashOffset, opacity: s.op };
  const node =
    s.k === "rect" ? <Rect x={s.x} y={s.y} width={s.w} height={s.h} rx={s.r} {...paint} /> : s.k === "circle" ? <Circle cx={s.x} cy={s.y} r={s.r} {...paint} /> : <Path d={s.d} {...paint} />;
  return s.rot ? (
    <G key={key} rotation={s.rot[0]} origin={`${s.rot[1]}, ${s.rot[2]}`}>
      {node}
    </G>
  ) : (
    <G key={key}>{node}</G>
  );
}
