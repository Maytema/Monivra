// Sign-in and registration. One screen that changes in place, each step sliding in:
// start (Google or e-mail, the questions below) -> choose (have an account or not) -> sign in / create account / forgotten
// password -> the code from the e-mail -> a new password.
// The password is sent to the server once and never kept on the phone; a forgotten one is replaced through a code sent to the e-mail.
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { BackHandler, ScrollView, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Pressable } from "../ui/pressable.tsx";
import { showInfo } from "../ui/dialogs.tsx";
import { usePalette, useT } from "../ui/app-context.tsx";
import { Button, Icon } from "../ui/kit.tsx";
import { authConfig } from "../platform/auth-config.ts";
import { httpTransport } from "../platform/auth-http.ts";
import { writeSession } from "../platform/auth-session.ts";
import { AuthError } from "../services/auth/http.ts";
import { CODE_LENGTH, isCompleteCode, isStrongEnough, isValidEmail, requestCode, requestRecovery, resendSignupCode, resendWait, signInWithPassword, signUp, updatePassword, verifyCode, type CodeKind, type Session } from "../services/auth/gotrue.ts";
import { accountMessage } from "./account-messages.ts";
import { FloatField, GoogleG, Note, PasswordHint, Shake, Stage } from "./sign-in-parts.tsx";
import { ProfileBadge, QuestionBadge } from "./sign-in-art.tsx";

type Step =
  | { name: "start" }
  | { name: "choose" }
  | { name: "info" }
  | { name: "login" }
  | { name: "signup" }
  | { name: "recover" }
  | { name: "code"; email: string; sentAt: number; kind: CodeKind }
  | { name: "newpass"; session: Session };

// How deep a step is: moving to a deeper one slides forward, to a shallower one slides back.
const DEPTH: Record<Step["name"], number> = { start: 0, choose: 1, info: 1, login: 2, signup: 2, recover: 2, code: 3, newpass: 4 };

// The questions of the "More details" step: what signing in gives, how to restore on another phone, whether it is safe.
const FAQ: readonly (readonly [string, string])[] = [
  ["What do I get by signing in?", "A copy of your data is kept in the cloud, and you can restore it on another phone."],
  ["How do I restore my data on another phone?", "Sign in to the same account on the new phone and restore the copy."],
  ["Is my password safe?", "The password is sent to the server once over a protected connection and is never kept on your phone."],
];

// `padded`: the page already sits inside the system bars (a layer over the screen), so no inset is added here.
// `onBack` on the first step: the page sits in the Profile (no guest button there, the arrow leaves); `title`: the top bar's title on the first steps.
export function SignIn({ onDone, onGuest, onBack, recoverFor, padded = false, topOnly = false, title }: { onDone: (session: Session) => void; onGuest: () => void; onBack?: () => void; recoverFor?: string; padded?: boolean; topOnly?: boolean; title?: string }) {
  const p = usePalette();
  const t = useT();
  const [step, setStepRaw] = useState<Step>(recoverFor ? { name: "recover" } : { name: "start" });
  const [dir, setDir] = useState<1 | -1>(1);
  const [email, setEmail] = useState(recoverFor ?? "");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shake, setShake] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [open, setOpen] = useState<number | null>(null);
  const [passwordFocus, setPasswordFocus] = useState(false);
  const system = useSafeAreaInsets();
  const insets = padded ? { top: 0, bottom: 0 } : topOnly ? { top: system.top, bottom: 0 } : system;
  const codeInput = useRef<ComponentRef<typeof TextInput>>(null);

  const go = (next: Step) => {
    setDir(DEPTH[next.name] >= DEPTH[step.name] ? 1 : -1);
    setError(null);
    setStepRaw(next);
  };
  const fail = (reason: Parameters<typeof accountMessage>[0]) => {
    setError(accountMessage(reason));
    setShake((n) => n + 1);
  };
  const reasonOfFailure = (failure: unknown) => (failure instanceof AuthError ? failure.reason : "unexpected");

  // The resend countdown runs only while a code is being typed.
  useEffect(() => {
    if (step.name !== "code") return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [step.name]);

  const guard = (address: string): boolean => {
    if (!authConfig) return fail("not-configured"), false;
    if (!isValidEmail(address)) return fail("invalid-email"), false;
    return true;
  };

  // Runs one request with the busy state and the error handling that every step shares.
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (failure) {
      fail(reasonOfFailure(failure));
    } finally {
      setBusy(false);
    }
  };

  const finish = async (session: Session) => {
    await writeSession(session);
    onDone(session);
  };

  const openCode = (address: string, kind: CodeKind) => {
    setCode("");
    go({ name: "code", email: address, sentAt: Date.now(), kind });
  };

  const login = () => {
    if (!guard(email)) return;
    if (password.length === 0) return fail("wrong-password");
    void run(async () => {
      try {
        await finish(await signInWithPassword(authConfig!, httpTransport, email.trim(), password, Date.now()));
      } catch (failure) {
        // An account whose e-mail was never confirmed gets a new code at once, and the code screen opens.
        if (!(failure instanceof AuthError) || failure.reason !== "unconfirmed") throw failure;
        await resendSignupCode(authConfig!, httpTransport, email.trim());
        openCode(email.trim(), "signup");
        setError(accountMessage("unconfirmed"));
      }
    });
  };

  const create = () => {
    if (!guard(email)) return;
    if (!isStrongEnough(password)) return fail("weak-password");
    if (password !== again) return fail("password-mismatch");
    void run(async () => {
      const session = await signUp(authConfig!, httpTransport, email.trim(), password, Date.now());
      if (session) await finish(session);
      else openCode(email.trim(), "signup");
    });
  };

  const sendRecovery = () => {
    if (!guard(email)) return;
    void run(async () => {
      await requestRecovery(authConfig!, httpTransport, email.trim());
      openCode(email.trim(), "recovery");
    });
  };

  const resend = (address: string, kind: CodeKind) =>
    void run(async () => {
      if (kind === "signup") await resendSignupCode(authConfig!, httpTransport, address);
      else if (kind === "recovery") await requestRecovery(authConfig!, httpTransport, address);
      else await requestCode(authConfig!, httpTransport, address);
      setCode("");
      setStepRaw({ name: "code", email: address, sentAt: Date.now(), kind });
    });

  const check = (digits: string, address: string, kind: CodeKind) => {
    if (!authConfig || busy) return;
    setBusy(true);
    setError(null);
    void verifyCode(authConfig, httpTransport, address, digits, Date.now(), kind)
      .then(async (session) => {
        if (kind === "recovery") go({ name: "newpass", session });
        else await finish(session);
      })
      .catch((failure: unknown) => {
        setCode("");
        fail(reasonOfFailure(failure));
        codeInput.current?.focus();
      })
      .finally(() => setBusy(false));
  };

  const onCodeChange = (text: string) => {
    const digits = text.replace(/\D/g, "").slice(0, CODE_LENGTH);
    setCode(digits);
    if (step.name === "code" && isCompleteCode(digits)) check(digits, step.email, step.kind);
  };

  const saveNew = () => {
    if (step.name !== "newpass") return;
    if (!isStrongEnough(password)) return fail("weak-password");
    if (password !== again) return fail("password-mismatch");
    void run(async () => {
      await updatePassword(authConfig!, httpTransport, step.session, password);
      await finish(step.session);
    });
  };

  const backFrom = () => {
    setPassword("");
    setAgain("");
    if (step.name === "code") return go(step.kind === "signup" ? { name: "signup" } : step.kind === "recovery" ? { name: "recover" } : { name: "login" });
    if (recoverFor && step.name === "recover") return onBack?.();
    if (step.name === "start") return onBack?.();
    go(step.name === "choose" || step.name === "info" ? { name: "start" } : { name: "choose" });
  };

  // The system's back goes one step back, like the arrow; from the first step it leaves as it did.
  const backRef = useRef(backFrom);
  backRef.current = backFrom;
  const firstRef = useRef(true);
  firstRef.current = step.name === "start" || (!!recoverFor && step.name === "recover");
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (firstRef.current) return false;
      backRef.current();
      return true;
    });
    return () => sub.remove();
  }, []);

  const wait = step.name === "code" ? resendWait(step.sentAt, now) : 0;
  const big = step.name === "start" || step.name === "choose";
  const barTitle = step.name === "login" ? "Sign in" : step.name === "signup" ? "Sign up" : step.name === "recover" ? "Forgot the password?" : step.name === "newpass" ? "New password" : step.name === "info" ? "Information" : step.name === "code" ? (step.kind === "signup" ? "Confirm your e-mail" : "Enter the code") : (title ?? "");
  const showBack = step.name !== "newpass" && (step.name !== "start" || !!onBack);
  const mismatch = again.length > 0 && password !== again;

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, backgroundColor: p.bg, paddingBottom: Math.max(16, insets.bottom + 8) }}>
      {/* The top bar: the arrow and, on the short steps, the title. The two first steps have the big badge instead. */}
      <View style={{ height: 56 + insets.top, paddingTop: insets.top, flexDirection: "row", alignItems: "center", paddingHorizontal: 8 }}>
        {showBack ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t.t("Back")} onPress={backFrom} hitSlop={8} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
            <Icon name="back" size={24} color={p.ink} />
          </Pressable>
        ) : (
          <View style={{ width: 44 }} />
        )}
        <Text numberOfLines={1} accessibilityRole="header" style={{ flex: 1, textAlign: "center", color: p.ink, fontSize: 19, fontWeight: "500" }}>{barTitle ? t.t(barTitle) : ""}</Text>
        <View style={{ width: 44 }} />
      </View>
      {big ? (
        <View style={{ height: 150, alignItems: "center", justifyContent: "center", marginTop: 6 }}>
          <Stage id={step.name} dir={dir}>{step.name === "start" ? <ProfileBadge size={110} /> : <QuestionBadge size={110} />}</Stage>
        </View>
      ) : null}

      <View style={{ paddingHorizontal: 24, flex: 1 }}>
        <Stage id={step.name} dir={dir}>
          {big ? (
            <Text accessibilityRole="header" style={{ color: p.ink, fontSize: 24, fontWeight: "500", textAlign: "center", marginTop: 14 }}>
              {t.t(step.name === "start" ? "Login to the application" : "Do you have an account?")}
            </Text>
          ) : null}
          {step.name === "info" ? null : <Text style={{ color: p.muted, fontSize: 15, lineHeight: 22, textAlign: "center", marginTop: big ? 8 : 4, marginBottom: big ? 22 : 16, paddingHorizontal: 8 }}>
            {step.name === "start" ? t.t("Sign in to keep a copy of your data and restore it on another phone.") : null}
            {step.name === "choose" ? t.t("Sign in if you are already registered, or create a new account.") : null}
            {step.name === "login" ? t.t("Enter your e-mail and password.") : null}
            {step.name === "signup" ? t.t("We will send a code to confirm your e-mail.") : null}
            {step.name === "recover" ? t.t("We will send a code to your e-mail. With it you can set a new password.") : null}
            {step.name === "newpass" ? t.t("Choose a new password for your account.") : null}
            {step.name === "code" ? t.t("We sent a {count}-digit code to {email}.", { count: CODE_LENGTH, email: step.email }) : null}
          </Text>}

          {step.name === "start" ? (
            <>
              {/* One row leads to the questions; they are not on this page, so it stays short. */}
              <Pressable accessibilityRole="button" onPress={() => go({ name: "info" })} style={{ flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 14, paddingHorizontal: 4, borderBottomWidth: 1, borderBottomColor: p.line, marginBottom: 26 }}>
                <Icon name="info" size={22} color={p.accentInk} />
                <Text style={{ flex: 1, color: p.ink, fontSize: 16 }}>{t.t("More details")}</Text>
                <Icon name="right" size={20} color={p.accentInk} />
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => void showInfo("Sign-in with Google is not available yet. It is coming soon.", "Google sign-in", "Got it")} style={({ pressed }) => ({ height: 54, borderRadius: 27, borderWidth: 1.5, borderColor: p.accent, backgroundColor: p.soft, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 12, opacity: pressed ? 0.85 : 1 })}>
                <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: "#ffffff", alignItems: "center", justifyContent: "center" }}>
                  <GoogleG />
                </View>
                <Text style={{ color: p.ink, fontSize: 16, fontWeight: "600" }}>{t.t("Continue with Google")}</Text>
              </Pressable>
              <View style={{ height: 12 }} />
              <Pressable accessibilityRole="button" onPress={() => go({ name: "choose" })} style={({ pressed }) => ({ height: 54, borderRadius: 27, borderWidth: 1.5, borderColor: p.line, backgroundColor: p.bg, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 12, opacity: pressed ? 0.75 : 1 })}>
                <Icon name="mail" size={20} color={p.ink} />
                <Text style={{ color: p.ink, fontSize: 16, fontWeight: "500" }}>{t.t("Continue with e-mail")}</Text>
              </Pressable>
            </>
          ) : null}

          {step.name === "info" ? (
            <View>
              {FAQ.map(([question, answer], i) => (
                <View key={question} style={{ borderBottomWidth: i === FAQ.length - 1 ? 0 : 1, borderBottomColor: p.line }}>
                  <Pressable accessibilityRole="button" accessibilityState={{ expanded: open === i }} onPress={() => setOpen(open === i ? null : i)} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 17, paddingHorizontal: 4 }}>
                    <Text style={{ flex: 1, color: p.ink, fontSize: 16.5, lineHeight: 23 }}>{t.t(question)}</Text>
                    <View style={{ transform: [{ rotate: open === i ? "45deg" : "0deg" }] }}>
                      <Icon name="plus" size={22} color={p.accentInk} />
                    </View>
                  </Pressable>
                  {open === i ? <Text style={{ color: p.muted, fontSize: 15, lineHeight: 22, paddingBottom: 17, paddingHorizontal: 4 }}>{t.t(answer)}</Text> : null}
                </View>
              ))}
            </View>
          ) : null}

          {step.name === "login" || step.name === "signup" || step.name === "recover" ? (
            <Shake tick={shake}>
              <FloatField label="E-mail" value={email} onChange={setEmail} icon="mail" placeholder="example@gmail.com" keyboard="email-address" error={error !== null && step.name !== "login"} returnKey={step.name === "recover" ? "send" : "next"} onSubmit={step.name === "recover" ? sendRecovery : undefined} editable={!busy} />
              {step.name !== "recover" ? (
                <View style={{ marginTop: 16, zIndex: 10 }}>
                  <FloatField label="Password" value={password} onChange={setPassword} icon="lock" secret error={error !== null && step.name === "login"} returnKey={step.name === "login" ? "done" : "next"} onSubmit={step.name === "login" ? login : undefined} editable={!busy} onFocusChange={setPasswordFocus} />
                  {step.name === "signup" ? <PasswordHint value={password} visible={passwordFocus} /> : null}
                </View>
              ) : null}
              {step.name === "signup" ? (
                <>
                  <View style={{ marginTop: 16 }}>
                    <FloatField label="Repeat password" value={again} onChange={setAgain} icon="lock" secret error={mismatch} returnKey="done" onSubmit={create} editable={!busy} />
                  </View>
                </>
              ) : null}
            </Shake>
          ) : null}

          {step.name === "newpass" ? (
            <Shake tick={shake}>
              <View style={{ zIndex: 10 }}>
                <FloatField label="New password" value={password} onChange={setPassword} icon="lock" secret autoFocus returnKey="next" editable={!busy} onFocusChange={setPasswordFocus} />
                <PasswordHint value={password} visible={passwordFocus} />
              </View>
              <View style={{ marginTop: 16 }}>
                <FloatField label="Repeat password" value={again} onChange={setAgain} icon="lock" secret error={mismatch} returnKey="done" onSubmit={saveNew} editable={!busy} />
              </View>
            </Shake>
          ) : null}

          {step.name === "code" ? (
            <>
              {/* Three digits, a gap, three digits: a code is easier to read and to remember in groups. */}
              <Shake tick={shake}>
                <Pressable accessibilityRole="none" onPress={() => codeInput.current?.focus()} style={{ flexDirection: "row", gap: 18 }}>
                  {[0, 3].map((from) => (
                    <View key={from} style={{ flex: 1, flexDirection: "row", gap: 8 }}>
                      {[0, 1, 2].map((k) => {
                        const i = from + k;
                        const active = i === Math.min(code.length, CODE_LENGTH - 1) && !busy && !error;
                        return (
                          <View key={i} style={{ flex: 1, height: 60, borderRadius: 14, borderWidth: active ? 2 : 1.5, borderColor: error ? p.negative : active ? p.accent : p.line, backgroundColor: p.bg, alignItems: "center", justifyContent: "center" }}>
                            <Text style={{ color: p.ink, fontSize: 25, fontWeight: "600" }}>{code[i] ?? ""}</Text>
                          </View>
                        );
                      })}
                    </View>
                  ))}
                  {/* One hidden field takes the digits, the paste and the code from the keyboard's suggestion. */}
                  <TextInput ref={codeInput} value={code} onChangeText={onCodeChange} keyboardType="number-pad" maxLength={CODE_LENGTH + 2} autoFocus autoComplete="sms-otp" textContentType="oneTimeCode" editable={!busy} accessibilityLabel={t.t("Code")} style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, opacity: 0 }} />
                </Pressable>
              </Shake>
              {error === null ? <Text style={{ color: p.muted, fontSize: 13, lineHeight: 18, textAlign: "center", marginTop: 14, paddingHorizontal: 10 }}>{t.t("The code is checked as soon as you enter it. You can paste it too.")}</Text> : null}
              {/* One line: the question and, after it, either the countdown or the link. */}
              <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", alignItems: "center", marginTop: 22, gap: 6 }}>
                <Text style={{ color: p.muted, fontSize: 14.5 }}>{t.t("Didn't get the code?")}</Text>
                {wait > 0 ? (
                  <Text style={{ color: p.muted, fontSize: 14.5, fontWeight: "500" }}>{t.t("Send again in {seconds} s", { seconds: Math.ceil(wait / 1000) })}</Text>
                ) : (
                  <Pressable accessibilityRole="button" disabled={busy} onPress={() => resend(step.email, step.kind)} hitSlop={12}>
                    <Text style={{ color: p.accentInk, fontSize: 14.5, fontWeight: "600" }}>{t.t("Send again")}</Text>
                  </Pressable>
                )}
              </View>
            </>
          ) : null}

          {error && step.name !== "choose" ? <Note text={t.t(error)} bad /> : null}

          {step.name === "login" ? (
            <>
              <Pressable accessibilityRole="button" onPress={() => go({ name: "recover" })} hitSlop={10} style={{ alignSelf: "flex-start", marginTop: 14, marginLeft: 4 }}>
                <Text style={{ color: p.accentInk, fontSize: 14.5 }}>{t.t("Forgot the password?")}</Text>
              </Pressable>
              <View style={{ marginTop: 18 }}>
                <Button label="Sign in" onPress={login} busy={busy} disabled={busy} />
              </View>
            </>
          ) : null}
          {step.name === "signup" ? (
            <View style={{ marginTop: 18 }}>
              <Button label="Sign up" onPress={create} busy={busy} disabled={busy} />
            </View>
          ) : null}
          {step.name === "recover" ? (
            <View style={{ marginTop: 18 }}>
              <Button label="Send code" onPress={sendRecovery} busy={busy} disabled={busy} />
            </View>
          ) : null}
          {step.name === "newpass" ? (
            <View style={{ marginTop: 18 }}>
              <Button label="Save password" onPress={saveNew} busy={busy} disabled={busy} />
            </View>
          ) : null}
        </Stage>

        <View style={{ flex: 1, minHeight: 20 }} />
        {step.name === "choose" ? (
          <Stage id="choose-buttons" dir={dir}>
            <Button label="Sign in" onPress={() => go({ name: "login" })} />
            <View style={{ height: 12 }} />
            <Button kind="outline" label="Sign up" onPress={() => go({ name: "signup" })} />
          </Stage>
        ) : null}
        {/* Only at the very first start, where signing in is offered: a thin line, not a button to press first. */}
        {step.name === "start" && !padded && !onBack ? (
          <Pressable accessibilityRole="button" onPress={onGuest} style={({ pressed }) => ({ height: 42, borderRadius: 21, borderWidth: 1, borderColor: p.line, alignItems: "center", justifyContent: "center", marginTop: 20, opacity: pressed ? 0.6 : 1 })}>
            <Text style={{ color: p.muted, fontSize: 14.5 }}>{t.t("Continue as guest")}</Text>
          </Pressable>
        ) : null}
      </View>
    </ScrollView>
  );
}
