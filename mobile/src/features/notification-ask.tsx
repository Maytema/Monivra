// The question about notifications (the owner, 2026-11-22): not at the very start but a while after it, a window with
// a bell that shakes now and then. "Allow" asks the system and, when it allows, turns on a reminder every day at 8 pm
// (the time and the frequency are changed in the settings, where it can also be turned off); "Later" asks again in a
// few days. Nothing is asked of a person who has already allowed or blocked notifications.
import { useEffect, useRef } from "react";
import { Animated, Easing, Text, View } from "react-native";
import Svg, { Circle, Ellipse, Path, Rect } from "react-native-svg";
import { notificationsAllowed, notificationState } from "../platform/notifications.ts";
import { readAnswer, writeAnswer } from "../platform/notification-ask.ts";
import { useCommand, useLedger, usePalette, useT } from "../ui/app-context.tsx";
import { Button } from "../ui/kit.tsx";
import { sheets, useCloseLayer } from "../ui/sheets.tsx";

const AFTER_START_MS = 25_000;
const AGAIN_AFTER_MS = 3 * 24 * 3600 * 1000;

// A bell with a face, hung by its top: it is jerked twice quickly, the swing dying down (about 14°, 10°, 5°, 2°) within
// two thirds of a second, rests a while, and again. The bell and its tongue are views that are turned and moved on the
// native driver (transform about the hanger), so the shake is not drawn by the JavaScript thread: it does not stutter
// when that thread is busy. (react-native-svg ignores the origin of an animated group, so an SVG group could not be
// turned about the hanger without the three-group helper, which runs on the JavaScript thread.)
const BELL = { position: "absolute", left: 0, top: 0, width: 140, height: 140 } as const;
const INK = "#1e2a60";
// Two faces on the same bell, cross-faded by the native driver: calm (round eyes with a shine, a small smile) and glad (the eyes
// close into arches, the mouth opens with a tongue). The bell is glad while it rings and calm in between.
function CalmFace() {
  return (
    <Svg width={140} height={140} viewBox="0 0 140 140">
      <Circle cx={58} cy={70} r={5.2} fill={INK} />
      <Circle cx={82} cy={70} r={5.2} fill={INK} />
      <Circle cx={56.2} cy={68} r={1.7} fill="#ffffff" />
      <Circle cx={80.2} cy={68} r={1.7} fill="#ffffff" />
      <Ellipse cx={47} cy={80} rx={5.5} ry={3.2} fill="#ff8fb1" opacity={0.75} />
      <Ellipse cx={93} cy={80} rx={5.5} ry={3.2} fill="#ff8fb1" opacity={0.75} />
      <Path d="M65 79Q70 84.5 75 79" stroke={INK} strokeWidth={2.4} strokeLinecap="round" fill="none" />
    </Svg>
  );
}
function GladFace() {
  return (
    <Svg width={140} height={140} viewBox="0 0 140 140">
      <Path d="M52 72Q58 63 64 72" stroke={INK} strokeWidth={3} strokeLinecap="round" fill="none" />
      <Path d="M76 72Q82 63 88 72" stroke={INK} strokeWidth={3} strokeLinecap="round" fill="none" />
      <Ellipse cx={46} cy={81} rx={6} ry={3.4} fill="#ff6f9c" opacity={0.85} />
      <Ellipse cx={94} cy={81} rx={6} ry={3.4} fill="#ff6f9c" opacity={0.85} />
      <Path d="M61 79Q70 96 79 79Z" fill="#7a1f3d" />
      <Path d="M65.5 88Q70 83.5 74.5 88Q70 92 65.5 88Z" fill="#ff6b9a" />
    </Svg>
  );
}
function Bell() {
  const turn = useRef(new Animated.Value(0)).current;
  const joy = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const shake = (to: number, ms: number) => Animated.timing(turn, { toValue: to, duration: ms, easing: Easing.inOut(Easing.sin), useNativeDriver: true });
    const mood = (to: number, ms: number) => Animated.timing(joy, { toValue: to, duration: ms, useNativeDriver: true });
    const ring = Animated.sequence([shake(1, 90), shake(-0.72, 120), shake(0.36, 110), shake(-0.15, 100), shake(0, 90)]);
    const loop = Animated.loop(Animated.sequence([Animated.delay(1000), Animated.parallel([mood(1, 70), ring]), Animated.delay(150), mood(0, 220), Animated.delay(2000)]));
    loop.start();
    return () => loop.stop();
  }, [turn, joy]);
  const angle = turn.interpolate({ inputRange: [-1, 1], outputRange: ["-14deg", "14deg"] });
  const tongue = turn.interpolate({ inputRange: [-1, 1], outputRange: [6, -6] });
  const calm = joy.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });
  return (
    <View style={{ width: 140, height: 140 }}>
      <Animated.View style={[BELL, { transform: [{ rotate: angle }], transformOrigin: "70px 14px" }]}>
        <Svg width={140} height={140} viewBox="0 0 140 140">
          <Circle cx={70} cy={16} r={6.5} fill="#4a6cf7" />
          <Path d="M24 106C24 99 36 96 38 82C40 52 49 27 70 25C91 27 100 52 102 82C104 96 116 99 116 106Z" fill="#5b7cfa" />
          <Path d="M45 80C46 58 52 41 62 34" stroke="#ffffff" strokeOpacity={0.55} strokeWidth={5} strokeLinecap="round" fill="none" />
          <Rect x={20} y={102} width={100} height={12} rx={6} fill="#4767f0" />
        </Svg>
        <Animated.View style={[BELL, { opacity: calm }]}>
          <CalmFace />
        </Animated.View>
        <Animated.View style={[BELL, { opacity: joy }]}>
          <GladFace />
        </Animated.View>
        <Animated.View style={[BELL, { transform: [{ translateX: tongue }] }]}>
          <Svg width={140} height={140} viewBox="0 0 140 140">
            <Path d="M60 113H80A10 10 0 0 1 60 113Z" fill="#ff2d92" />
          </Svg>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

function Ask() {
  const p = usePalette();
  const t = useT();
  const close = useCloseLayer();
  const run = useCommand();
  const allow = async () => {
    close();
    if (await notificationsAllowed(true)) {
      run((tx) => (tx.setSettings({ notifications: true, periodic: true, notificationTime: "20:00", notificationFrequency: "Every day" }), true));
      void writeAnswer("allowed");
    } else void writeAnswer("refused");
  };
  const later = () => {
    close();
    void writeAnswer("later");
  };
  return (
    <View>
      <Text style={{ color: p.ink, fontSize: 24, fontWeight: "500", textAlign: "center" }}>{t.t("Allow to show notifications")}</Text>
      <View style={{ alignItems: "center", marginVertical: 16 }}>
        <Bell />
      </View>
      <Text style={{ color: p.muted, fontSize: 15, lineHeight: 22, textAlign: "center", marginBottom: 10 }}>{t.t("Allow us to show notifications so that we can remind you to record expenses or income.")}</Text>
      <Text style={{ color: p.muted, fontSize: 15, lineHeight: 22, textAlign: "center", marginBottom: 20 }}>{t.t("You can disable or enable notifications, as well as adjust the frequency and time of notifications in the settings.")}</Text>
      <View style={{ gap: 10 }}>
        <Button label="Allow" onPress={() => void allow()} />
        <Button label="Later" kind="outline" onPress={later} />
      </View>
    </View>
  );
}

// Mounted once while the application is open: after a while it opens the question, if it is due.
export function NotificationAsk() {
  const settings = useLedger().settings;
  const already = useRef(settings.notifications);
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      void (async () => {
        if (already.current) return;
        if ((await notificationState()) !== "default") return;
        const last = await readAnswer();
        if (last && (last.answer !== "later" || Date.now() - last.at < AGAIN_AFTER_MS)) return;
        if (!cancelled) sheets.open(<Ask />, "dialog");
      })();
    }, AFTER_START_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);
  return null;
}
