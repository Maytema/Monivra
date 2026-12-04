// Sign-in: one screen for the e-mail, and the same screen turns into the code entry (no other pages).
// The person types the code from the e-mail, or pastes it; the sixth digit checks it at once.
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { ScrollView, Text, TextInput, View } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Pressable } from "../ui/pressable.tsx";
import { BrandMark } from "../ui/brand-mark.tsx";
import { usePalette, useT } from "../ui/app-context.tsx";
import { Button, Icon } from "../ui/kit.tsx";
import { APP_VERSION } from "../application/store.ts";
import { authConfig } from "../platform/auth-config.ts";
import { httpTransport } from "../platform/auth-http.ts";
import { writeSession } from "../platform/auth-session.ts";
import { AuthError } from "../services/auth/http.ts";
import { CODE_LENGTH, isCompleteCode, isValidEmail, requestCode, resendWait, verifyCode, type Session } from "../services/auth/gotrue.ts";
import { accountMessage } from "./account-messages.ts";

type Step = { name: "email" } | { name: "code"; email: string; sentAt: number };

export function SignIn({ onDone, onGuest, onBack }: { onDone: (session: Session) => void; onGuest: () => void; onBack?: () => void }) {
  const p = usePalette();
  const t = useT();
  const [step, setStep] = useState<Step>({ name: "email" });
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [soon, setSoon] = useState(false);
  const [focus, setFocus] = useState(false);
  const insets = useSafeAreaInsets();
  const codeInput = useRef<ComponentRef<typeof TextInput>>(null);

  // The resend countdown is shown only while the code is being typed.
  useEffect(() => {
    if (step.name !== "code") return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [step.name]);

  const send = async (address: string) => {
    if (!authConfig) return setError(accountMessage("not-configured"));
    if (!isValidEmail(address)) return setError(accountMessage("invalid-email"));
    setBusy(true);
    setError(null);
    try {
      await requestCode(authConfig, httpTransport, address.trim());
      setCode("");
      setStep({ name: "code", email: address.trim(), sentAt: Date.now() });
    } catch (failure) {
      setError(accountMessage(failure instanceof AuthError ? failure.reason : "unexpected"));
    } finally {
      setBusy(false);
    }
  };

  const check = async (digits: string, address: string) => {
    if (!authConfig || busy) return;
    setBusy(true);
    setError(null);
    try {
      const session = await verifyCode(authConfig, httpTransport, address, digits, Date.now());
      await writeSession(session);
      onDone(session);
    } catch (failure) {
      setCode("");
      setError(accountMessage(failure instanceof AuthError ? failure.reason : "unexpected"));
      codeInput.current?.focus();
    } finally {
      setBusy(false);
    }
  };

  const onCodeChange = (text: string) => {
    const digits = text.replace(/\D/g, "").slice(0, CODE_LENGTH);
    setCode(digits);
    if (step.name === "code" && isCompleteCode(digits)) void check(digits, step.email);
  };

  const field = { borderColor: focus ? p.accent : p.line, borderWidth: focus ? 2 : 1.5, backgroundColor: p.dark ? p.dialog : "#ffffff", borderRadius: 16, height: 60, paddingHorizontal: focus ? 14 : 15 } as const;
  const wait = step.name === "code" ? resendWait(step.sentAt, now) : 0;
  const heroHeight = 236 + insets.top;

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, backgroundColor: p.bg, paddingBottom: Math.max(20, insets.bottom + 12) }}>
      {/* The top of the screen: a soft glow of the accent colour, the mark in a round badge, a cloud on it (e-mail step) or an envelope (code step). */}
      <View style={{ height: step.name === "email" ? heroHeight : 170 + insets.top, alignItems: "center", justifyContent: "center", paddingTop: insets.top }}>
        <Svg style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0 }} width="100%" height="100%">
          <Defs>
            <LinearGradient id="glow" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={p.tint} stopOpacity={1} />
              <Stop offset="1" stopColor={p.bg} stopOpacity={1} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#glow)" />
        </Svg>
        <Svg width={250} height={250} style={{ position: "absolute", top: insets.top - 6 }} pointerEvents="none">
          <Circle cx={125} cy={125} r={125} fill={p.accent} opacity={0.05} />
          <Circle cx={125} cy={125} r={95} fill={p.accent} opacity={0.07} />
        </Svg>
        <View style={{ width: 96, height: 96, borderRadius: 48, backgroundColor: step.name === "email" || !p.dark ? "#ffffff" : p.dialog, alignItems: "center", justifyContent: "center", elevation: 6, shadowColor: "#50206a", shadowOpacity: 0.16, shadowRadius: 14, shadowOffset: { width: 0, height: 6 } }}>
          {step.name === "email" ? <BrandMark height={50} /> : <Icon name="mail" size={36} color={p.accent} />}
          <View style={{ position: "absolute", right: -4, bottom: 2, width: 32, height: 32, borderRadius: 16, backgroundColor: step.name === "email" ? p.accent : p.positive, borderWidth: 3, borderColor: step.name === "email" || !p.dark ? "#ffffff" : p.dialog, alignItems: "center", justifyContent: "center" }}>
            <Icon name={step.name === "email" ? "cloud" : "check"} size={15} color="#ffffff" />
          </View>
        </View>
        {step.name === "code" ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t.t("Change e-mail")} onPress={() => (onBack ? onBack() : setStep({ name: "email" }))} hitSlop={8} style={{ position: "absolute", left: 16, top: insets.top + 8, width: 44, height: 44, borderRadius: 22, backgroundColor: p.dark ? p.dialog : "#ffffff", alignItems: "center", justifyContent: "center" }}>
            <Icon name="back" size={22} color={p.ink} />
          </Pressable>
        ) : null}
      </View>

      <View style={{ paddingHorizontal: 24 }}>
        {step.name === "email" ? (
          <>
            <Text accessibilityRole="header" style={{ color: p.ink, fontSize: 28, fontWeight: "600", textAlign: "center" }}>{t.t("Welcome")}</Text>
            <Text style={{ color: p.muted, fontSize: 15, lineHeight: 22, textAlign: "center", marginTop: 8, marginBottom: 22, paddingHorizontal: 8 }}>
              {t.t("Sign in to keep a copy of your data and restore it on another phone.")}
            </Text>
            <View style={[{ flexDirection: "row", alignItems: "center", gap: 12 }, field, error ? { borderColor: p.negative } : null]}>
              <Icon name="mail" size={22} color={focus ? p.accent : p.muted} />
              <TextInput
                value={email}
                onChangeText={(v) => setEmail(v)}
                onFocus={() => setFocus(true)}
                onBlur={() => setFocus(false)}
                placeholder="example@gmail.com"
                placeholderTextColor={p.muted}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                textContentType="emailAddress"
                returnKeyType="send"
                onSubmitEditing={() => void send(email)}
                editable={!busy}
                accessibilityLabel={t.t("E-mail")}
                style={{ flex: 1, fontSize: 16, color: p.ink, paddingVertical: 0 }}
              />
            </View>
            {error ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 9, marginHorizontal: 4 }}>
                <Icon name="info" size={16} color={p.negative} />
                <Text style={{ color: p.negative, fontSize: 13.5, flex: 1 }}>{error}</Text>
              </View>
            ) : null}
            <View style={{ marginTop: 16 }}>
              <Button label="Get code" onPress={() => void send(email)} busy={busy} disabled={busy} />
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginVertical: 16 }}>
              <View style={{ flex: 1, height: 1, backgroundColor: p.line }} />
              <Text style={{ color: p.muted, fontSize: 13 }}>{t.t("or")}</Text>
              <View style={{ flex: 1, height: 1, backgroundColor: p.line }} />
            </View>
            <Pressable accessibilityRole="button" onPress={() => setSoon(true)} style={({ pressed }) => ({ height: 54, borderRadius: 27, borderWidth: 1.5, borderColor: p.line, backgroundColor: p.dark ? p.dialog : "#ffffff", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 12, opacity: pressed ? 0.75 : 1 })}>
              <GoogleG />
              <Text style={{ color: p.ink, fontSize: 16, fontWeight: "500" }}>{t.t("Continue with Google")}</Text>
            </Pressable>
            {soon ? <Text style={{ color: p.muted, fontSize: 13.5, textAlign: "center", marginTop: 10 }}>{t.t("Sign-in with Google is in development. For now, use your e-mail.")}</Text> : null}
          </>
        ) : (
          <>
            <Text accessibilityRole="header" style={{ color: p.ink, fontSize: 28, fontWeight: "600", textAlign: "center" }}>{t.t("Enter the code")}</Text>
            <Text style={{ color: p.muted, fontSize: 15, lineHeight: 22, textAlign: "center", marginTop: 8, marginBottom: 24 }}>
              {t.t("We sent a {count}-digit code to {email}.", { count: CODE_LENGTH, email: step.email })}
            </Text>
            {/* Three digits, a gap, three digits: a code is easier to read and to remember in groups. */}
            <Pressable accessibilityRole="none" onPress={() => codeInput.current?.focus()} style={{ flexDirection: "row", gap: 18 }}>
              {[0, 3].map((from) => (
                <View key={from} style={{ flex: 1, flexDirection: "row", gap: 8 }}>
                  {[0, 1, 2].map((k) => {
                    const i = from + k;
                    const digit = code[i] ?? "";
                    const active = i === Math.min(code.length, CODE_LENGTH - 1) && !busy && !error;
                    return (
                      <View key={i} style={{ flex: 1, height: 60, borderRadius: 14, borderWidth: active ? 2 : 1.5, borderColor: error ? p.negative : active ? p.accent : p.line, backgroundColor: p.dark ? p.dialog : "#ffffff", alignItems: "center", justifyContent: "center" }}>
                        <Text style={{ color: p.ink, fontSize: 25, fontWeight: "600" }}>{digit}</Text>
                      </View>
                    );
                  })}
                </View>
              ))}
              {/* One hidden field takes the digits, the paste and the code from the keyboard's suggestion. */}
              <TextInput
                ref={codeInput}
                value={code}
                onChangeText={onCodeChange}
                keyboardType="number-pad"
                maxLength={CODE_LENGTH + 2}
                autoFocus
                autoComplete="sms-otp"
                textContentType="oneTimeCode"
                editable={!busy}
                accessibilityLabel={t.t("Code")}
                style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, opacity: 0 }}
              />
            </Pressable>
            {error ? (
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 12 }}>
                <Icon name="info" size={16} color={p.negative} />
                <Text style={{ color: p.negative, fontSize: 13.5, flexShrink: 1 }}>{error}</Text>
              </View>
            ) : (
              <Text style={{ color: p.muted, fontSize: 13, lineHeight: 18, textAlign: "center", marginTop: 14, paddingHorizontal: 10 }}>{t.t("The code is checked as soon as you enter it. You can paste it too.")}</Text>
            )}
            {/* Not a button until it can be pressed: a plain line with a countdown, then the same line as a link. */}
            <View style={{ alignItems: "center", marginTop: 22 }}>
              <Text style={{ color: p.muted, fontSize: 14 }}>{t.t("Didn't get the code?")}</Text>
              {wait > 0 ? (
                <Text style={{ color: p.muted, fontSize: 15, fontWeight: "500", marginTop: 4 }}>{t.t("Send again in {seconds} s", { seconds: Math.ceil(wait / 1000) })}</Text>
              ) : (
                <Pressable accessibilityRole="button" disabled={busy} onPress={() => void send(step.email)} hitSlop={12} style={{ marginTop: 4 }}>
                  <Text style={{ color: p.accentInk, fontSize: 15, fontWeight: "600" }}>{t.t("Send again")}</Text>
                </Pressable>
              )}
            </View>
          </>
        )}

        <View style={{ flex: 1, minHeight: 28 }} />
        {step.name === "email" ? (
          <Pressable accessibilityRole="button" onPress={onGuest} hitSlop={12} style={{ alignItems: "center", paddingVertical: 12 }}>
            <Text style={{ color: p.muted, fontSize: 15 }}>{t.t("Continue as guest")}</Text>
          </Pressable>
        ) : null}
        <View style={{ flexDirection: "row", gap: 7, justifyContent: "center", alignItems: "flex-start", paddingHorizontal: 6, marginTop: 8 }}>
          <Icon name="lock" size={14} color={p.muted} />
          <Text style={{ color: p.muted, fontSize: 12, lineHeight: 16, flexShrink: 1 }}>{t.t("Protected connection. The code works once and expires soon.")}</Text>
        </View>
        <Text style={{ color: p.muted, fontSize: 11, textAlign: "center", marginTop: 10, opacity: 0.8 }}>{`Monivra · ${APP_VERSION}`}</Text>
      </View>
    </ScrollView>
  );
}

// The coloured "G" of Google, drawn in code (four arcs); the brand colours do not follow the theme.
function GoogleG() {
  return (
    <Svg width={20} height={20} viewBox="0 0 48 48">
      <Path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" />
      <Path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.2 5.5-4.7 7.2l7.3 5.7c4.3-4 6.7-9.9 6.7-17.4z" />
      <Path fill="#FBBC05" d="M10.5 28.7a14.5 14.5 0 0 1 0-9.4l-7.9-6.1a24 24 0 0 0 0 21.6l7.9-6.1z" />
      <Path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.3-5.7c-2 1.4-4.6 2.3-8.6 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" />
    </Svg>
  );
}
