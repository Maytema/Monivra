// Questions about the account (Profile → More details): only about signing in, the copy and the data, each answer opens
// under its question, the arrow turns.
import { useRef, useState } from "react";
import { Animated, Easing, ScrollView, Text, View } from "react-native";
import { Pressable } from "../ui/pressable.tsx";
import { usePalette, useT } from "../ui/app-context.tsx";
import { Icon } from "../ui/kit.tsx";

const QUESTIONS: [string, string][] = [
  ["What do I get when I sign in?", "A copy of your data in the cloud, which you can restore on a new phone, and a place for the features that come with the subscription."],
  ["Do I have to sign in to use the app?", "No. Everything works without an account, the data stays on this phone. Sign in only if you want a copy in the cloud."],
  ["How do I restore my data on a new phone?", "Sign in with the same e-mail and password. The app offers to take the copy from the cloud, or to add it to what is already on the phone."],
  ["I forgot my password. What now?", "Tap “Forgot the password?” on the sign-in screen. We send a code to your e-mail, and with it you set a new password."],
  ["Can I delete my account and data?", "You can sign out at any time, the data stays on the phone. Deleting the account and the copy on the server will be added in a later version."],
];

function Item({ q, a, last }: { q: string; a: string; last: boolean }) {
  const p = usePalette();
  const t = useT();
  const [open, setOpen] = useState(false);
  const turn = useRef(new Animated.Value(0)).current;
  const toggle = () => {
    Animated.timing(turn, { toValue: open ? 0 : 1, duration: 200, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    setOpen(!open);
  };
  return (
    <View style={{ borderBottomWidth: last ? 0 : 1, borderBottomColor: p.line }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={toggle} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 18, paddingHorizontal: 4 }}>
        <Text style={{ flex: 1, color: p.ink, fontSize: 16.5, lineHeight: 23 }}>{t.t(q)}</Text>
        <Animated.View style={{ transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "180deg"] }) }] }}>
          <Icon name="down" size={20} color={p.accentInk} />
        </Animated.View>
      </Pressable>
      {open ? <Text style={{ color: p.muted, fontSize: 15, lineHeight: 22, paddingHorizontal: 4, paddingBottom: 18 }}>{t.t(a)}</Text> : null}
    </View>
  );
}

export function AccountFaq() {
  return (
    <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 24 }}>
      {QUESTIONS.map(([q, a], i) => (
        <Item key={q} q={q} a={a} last={i === QUESTIONS.length - 1} />
      ))}
    </ScrollView>
  );
}
