// Setting or turning off the PIN, on a page of its own (the keys are the lock screen's): a line saying which PIN is asked for,
// the dots, the keys. Four digits fill the dots, the last dot is drawn first, then the PIN goes on (to its repeat, or is checked).
import { useRef, useState } from "react";
import { Text, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PIN_LENGTH } from "../domain/pin.ts";
import { haptic } from "../platform/haptics.ts";
import { checkPin, removePin, storePin } from "../platform/lock.ts";
import { appStore, usePalette, useT } from "../ui/app-context.tsx";
import { toast } from "../ui/dialogs.tsx";
import { enableBiometric, PinDots, PinPad, setLock } from "./lock.tsx";

// How long the last dot is given to fill before the page goes on.
const LAST_DOT_MS = 160;

export function PinScreen() {
  const p = usePalette();
  const t = useT();
  const insets = useSafeAreaInsets();
  const { mode, then } = useLocalSearchParams<{ mode?: string; then?: string }>();
  const remove = mode === "remove";
  const [first, setFirst] = useState<string | null>(null); // the new PIN, once it is typed; the next line asks to repeat it
  const [typed, setTyped] = useState("");
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);
  const save = (settings: Record<string, unknown>) => appStore().run((tx) => (tx.setSettings(settings), true));
  const wrong = (text: string, startOver: boolean) => {
    haptic("error");
    toast(t.t(text));
    setFailed(true);
    setTyped("");
    if (startOver) setFirst(null);
  };
  const complete = async (pin: string) => {
    try {
      if (remove) {
        if (!(await checkPin(pin))) return wrong("Incorrect PIN", false);
        await removePin();
        save({ pin: false, biometric: false });
        return router.back();
      }
      if (first === null) {
        setFirst(pin);
        return setTyped("");
      }
      if (pin !== first) return wrong("PINs do not match", true);
      await storePin(pin);
      // A person who turns the lock on expects the application to lock when it is left, so a new PIN also switches that on.
      save({ pin: { v: 3 }, relock: true });
      setLock({ locked: false, failures: 0 });
      router.back();
      if (then === "biometric") void enableBiometric(t);
    } finally {
      busy.current = false;
    }
  };
  const type = (v: string) => {
    if (busy.current) return;
    setFailed(false);
    setTyped(v);
    if (v.length !== PIN_LENGTH) return;
    busy.current = true;
    setTimeout(() => void complete(v), LAST_DOT_MS);
  };
  const line = remove ? "Enter your PIN" : first === null ? "Create a PIN code" : "Repeat PIN";
  return (
    <View style={{ flex: 1, backgroundColor: p.bg, alignItems: "center", justifyContent: "space-between", paddingHorizontal: 24, paddingTop: 56, paddingBottom: Math.max(insets.bottom, 12) + 24 }}>
      <Stack.Screen options={{ title: t.t(remove ? "Turn off PIN" : "Setting PIN") }} />
      <View style={{ alignItems: "center" }}>
        <Text style={{ color: p.ink, fontSize: 22, marginBottom: 26 }}>{t.t(line)}</Text>
        <PinDots length={PIN_LENGTH} value={typed} failed={failed} big />
      </View>
      <View style={{ width: "100%", maxWidth: 290 }}>
        <PinPad big hideDots length={PIN_LENGTH} value={typed} failed={failed} onChange={type} />
      </View>
    </View>
  );
}
