// Sign-in: one screen for the e-mail, and the same screen turns into the code entry (no other pages).
// The person types the code from the e-mail, or pastes it; the sixth digit checks it at once.
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { ScrollView, Text, TextInput, View } from "react-native";
import { Pressable } from "../ui/pressable.tsx";
import { BrandMark } from "../ui/brand-mark.tsx";
import { usePalette, useT } from "../ui/app-context.tsx";
import { Button } from "../ui/kit.tsx";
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

  const field = { backgroundColor: p.soft, borderColor: p.line, borderWidth: 1, borderRadius: 14, height: 52, paddingHorizontal: 16, fontSize: 16, color: p.ink } as const;

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, backgroundColor: p.bg, paddingHorizontal: 28, paddingTop: 64, paddingBottom: 32 }}>
      {step.name === "code" ? (
        <Pressable accessibilityRole="button" onPress={() => (onBack ? onBack() : setStep({ name: "email" }))} hitSlop={12} style={{ alignSelf: "flex-start", marginBottom: 8 }}>
          <Text style={{ color: p.accent, fontSize: 16 }}>{t.t("Change e-mail")}</Text>
        </Pressable>
      ) : null}

      <View style={{ alignItems: "center", marginBottom: 28 }}>
        <BrandMark height={64} />
      </View>

      {step.name === "email" ? (
        <>
          <Text accessibilityRole="header" style={{ color: p.ink, fontSize: 28, fontWeight: "600", textAlign: "center", marginBottom: 8 }}>{t.t("Welcome")}</Text>
          <Text style={{ color: p.muted, fontSize: 15, lineHeight: 22, textAlign: "center", marginBottom: 32 }}>
            {t.t("Sign in to keep a copy of your data and restore it on another phone.")}
          </Text>
          <TextInput
            value={email}
            onChangeText={(v) => setEmail(v)}
            placeholder={t.t("E-mail")}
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
            style={field}
          />
          {error ? <Text style={{ color: p.negative, fontSize: 14, marginTop: 10 }}>{error}</Text> : null}
          <View style={{ marginTop: 16 }}>
            <Button label="Get code" onPress={() => void send(email)} busy={busy} disabled={busy} />
          </View>
        </>
      ) : (
        <>
          <Text accessibilityRole="header" style={{ color: p.ink, fontSize: 28, fontWeight: "600", textAlign: "center", marginBottom: 8 }}>{t.t("Enter the code")}</Text>
          <Text style={{ color: p.muted, fontSize: 15, lineHeight: 22, textAlign: "center", marginBottom: 28 }}>
            {t.t("We sent a {count}-digit code to {email}.", { count: CODE_LENGTH, email: step.email })}
          </Text>
          <Pressable accessibilityRole="none" onPress={() => codeInput.current?.focus()} style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 12 }}>
            {Array.from({ length: CODE_LENGTH }, (_, i) => {
              const digit = code[i] ?? "";
              const active = i === Math.min(code.length, CODE_LENGTH - 1) && !busy;
              return (
                <View
                  key={i}
                  style={{
                    width: 46,
                    height: 58,
                    borderRadius: 14,
                    borderWidth: active ? 2 : 1,
                    borderColor: active ? p.accent : p.line,
                    backgroundColor: p.soft,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Text style={{ color: p.ink, fontSize: 24, fontWeight: "600" }}>{digit}</Text>
                </View>
              );
            })}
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
          {error ? <Text style={{ color: p.negative, fontSize: 14, marginTop: 10, textAlign: "center" }}>{error}</Text> : null}
          <View style={{ alignItems: "center", marginTop: 20 }}>
            {resendWait(step.sentAt, now) > 0 ? (
              <Text style={{ color: p.muted, fontSize: 14 }}>{t.t("Send again in {seconds} s", { seconds: Math.ceil(resendWait(step.sentAt, now) / 1000) })}</Text>
            ) : (
              <Pressable accessibilityRole="button" disabled={busy} onPress={() => void send(step.email)} hitSlop={12}>
                <Text style={{ color: p.accent, fontSize: 15, fontWeight: "600" }}>{t.t("Send again")}</Text>
              </Pressable>
            )}
          </View>
        </>
      )}

      <View style={{ flex: 1, minHeight: 32 }} />
      <Pressable accessibilityRole="button" onPress={onGuest} hitSlop={12} style={{ alignItems: "center", paddingVertical: 12 }}>
        <Text style={{ color: p.muted, fontSize: 15 }}>{t.t("Continue without signing in")}</Text>
      </Pressable>
    </ScrollView>
  );
}
