// The account on the phone: the sign-in screen before the application opens (unless the person chose to go
// without it), what happens to the data once they are signed in, and the automatic copy for Pro.
// Rules for the data are in services/auth/start.ts; this file does the steps.
import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { Button } from "../ui/kit.tsx";
import { LedgerLook, usePalette, useT } from "../ui/app-context.tsx";
import { sheets, useCloseLayer } from "../ui/sheets.tsx";
import { optionDialog, toast } from "../ui/dialogs.tsx";
import { appStore } from "../platform/app-store.ts";
import type { RestoreMode, ScheduledWay } from "../domain/restore.ts";
import { SCHEDULED_WAYS } from "./data.tsx";
import { authConfig } from "../platform/auth-config.ts";
import { httpTransport } from "../platform/auth-http.ts";
import { readAutoCopy, readGuestChoice, readSession, usableSession, writeAutoCopy, writeGuestChoice, writeLastSync, writeSession } from "../platform/auth-session.ts";
import { AuthError } from "../services/auth/http.ts";
import { endSession, type Session } from "../services/auth/gotrue.ts";
import { loadCopy, loadPlan, saveCopy } from "../services/auth/cloud.ts";
import { startAction } from "../services/auth/start.ts";
import { SignIn } from "./sign-in.tsx";
import { accountMessage } from "./account-messages.ts";

type Translate = ReturnType<typeof useT>;
type Phase = "loading" | "sign-in" | "open";

let phase: Phase = "loading";
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const setPhase = (next: Phase) => {
  phase = next;
  listeners.forEach((listener) => listener());
};

let started = false;
// The sign-in screen is shown when there is no session and the person has not chosen to go without one. Without the
// server's address in this build there is nothing to sign in to, so the application opens as before.
function startGate(): void {
  if (started) return;
  started = true;
  if (!authConfig) return setPhase("open");
  void Promise.all([readSession(), readGuestChoice()]).then(([session, guest]) => setPhase(session || guest ? "open" : "sign-in"));
}

const phoneHasRecords = (): boolean => {
  const state = appStore().getState();
  return state.status === "ready" && state.data.ops.length > 0;
};

// The data file of this phone is sent to the cloud; a person's own file is never touched.
async function uploadNow(session: Session, automatic: boolean): Promise<void> {
  if (!authConfig) return;
  const payload = appStore().exportDataFile();
  await saveCopy(authConfig, httpTransport, session.accessToken, payload, automatic);
  await writeLastSync(Date.now());
}

// Brings the cloud copy into this phone. A local backup is made first, so the copy this phone had is not lost.
function loadIntoPhone(payload: string, t: Translate): void {
  const store = appStore();
  try {
    if (phoneHasRecords()) store.createBackup("safety");
    store.importDataFile(payload);
    void writeLastSync(Date.now());
    toast(t.t("Data from the cloud is on this phone."));
  } catch {
    toast(t.t(accountMessage("copy-unreadable")));
  }
}

// What happens to the data at sign-in: nothing, an upload, a silent download, or the one question.
export async function settleAfterSignIn(session: Session, t: Translate): Promise<void> {
  if (!authConfig) return;
  try {
    // Without a subscription nothing is sent to the server or taken from it: the data stays on this phone.
    if ((await loadPlan(authConfig, httpTransport, session.accessToken)) !== "pro") {
      toast(t.t(accountMessage("pro-required")));
      return;
    }
    const cloud = await loadCopy(authConfig, httpTransport, session.accessToken);
    const action = startAction(cloud !== null, phoneHasRecords());
    if (action === "upload") await uploadNow(session, false);
    if (action === "download" && cloud) loadIntoPhone(cloud.payload, t);
    if (action === "ask" && cloud) sheets.open(<CopyChoice payload={cloud.payload} />, "sheet");
  } catch (failure) {
    toast(t.t(accountMessage(failure instanceof AuthError ? failure.reason : "unexpected")));
  }
}

// Puts the cloud copy into this phone with the store's restore (a safety backup first, as on the Data page).
async function restoreCloud(payload: string, mode: RestoreMode, scheduled: ScheduledWay, t: Translate): Promise<void> {
  try {
    await appStore().restoreFromFile(payload, { mode, scheduled, conflicts: "keep" });
    await writeLastSync(Date.now());
    toast(t.t(mode === "replace" ? "Data from the cloud replaced this phone's data. A backup of the earlier data was made." : "Data from the cloud is merged with this phone's data."));
  } catch {
    toast(t.t(accountMessage("copy-unreadable")));
  }
}

// The one question, shown only when both the cloud and this phone have records: two ways, as in the app's restore page.
function CopyChoice({ payload }: { payload: string }) {
  const p = usePalette();
  const t = useT();
  const close = useCloseLayer();
  const replace = () => {
    close();
    optionDialog("How to restore scheduled payments?", SCHEDULED_WAYS, "count", (way) => void restoreCloud(payload, "replace", way, t));
  };
  return (
    <View style={{ padding: 24, paddingBottom: 32, gap: 12, backgroundColor: p.sheet }}>
      <Text style={{ color: p.ink, fontSize: 20, fontWeight: "600" }}>{t.t("Data found in the cloud")}</Text>
      <Text style={{ color: p.muted, fontSize: 15, lineHeight: 22 }}>{t.t("There are records on this phone too. Choose how to use them.")}</Text>
      <Button
        label="Together"
        onPress={() => {
          close();
          void restoreCloud(payload, "merge", "count", t);
        }}
      />
      <Text style={{ color: p.muted, fontSize: 13, lineHeight: 18 }}>{t.t("The cloud data is added to this phone. Records that are in both keep the version on this phone.")}</Text>
      <Button kind="outline" label="Only from the cloud" onPress={replace} />
      <Text style={{ color: p.muted, fontSize: 13, lineHeight: 18 }}>{t.t("The data on this phone is replaced with the cloud copy. A backup of this phone is made first.")}</Text>
    </View>
  );
}

// The automatic copy is a setting of this phone. It is not a timer here: the background task checks once a day
// (platform/cloud-daily.ts) and sends the copy only when the data changed. The server still checks the plan.
export function setAutoCopy(on: boolean): Promise<void> {
  return writeAutoCopy(on);
}

// Opens the application's account layer for sign-in from Settings (the same screen as at start).
export function signInLayer(onDone: (session: Session) => void): void {
  sheets.open(<SignInLayer onDone={onDone} />, "full");
}

// Opens the same screens at "forgotten password" for a signed-in person who wants a new one (Profile).
export function changePasswordLayer(email: string, onDone: (session: Session) => void): void {
  sheets.open(<SignInLayer onDone={onDone} recoverFor={email} />, "full");
}

function SignInLayer({ onDone, recoverFor }: { onDone: (session: Session) => void; recoverFor?: string }) {
  const close = useCloseLayer();
  return (
    <LedgerLook>
      <SignIn
        padded
        recoverFor={recoverFor}
        onBack={() => close()}
        onGuest={() => close()}
        onDone={(session) => {
          close();
          onDone(session);
        }}
      />
    </LedgerLook>
  );
}

// Ends the session on this phone (and on the server). The data stays on the phone.
export async function signOutHere(): Promise<void> {
  const session = await readSession();
  if (session && authConfig) await endSession(authConfig, httpTransport, session);
  await writeSession(null);
  await setAutoCopy(false);
}

// "05.12 14:30": the day and the time of the last copy on this phone.
export function syncStamp(at: number): string {
  const d = new Date(at);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${two(d.getDate())}.${two(d.getMonth() + 1)} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

// "a•••@gmail.com": the first letter and the domain, enough to recognise the account without showing it.
export function maskEmail(email: string): string {
  const [name = "", domain = ""] = email.split("@");
  return `${name.slice(0, 1)}•••@${domain}`;
}

// The sign-in screen of the gate. It is drawn inside LedgerLook, because the translator exists only there.
function GateSignIn() {
  const t = useT();
  return (
    <SignIn
      onGuest={() => {
        void writeGuestChoice();
        setPhase("open");
      }}
      onDone={(session) => {
        setPhase("open");
        void settleAfterSignIn(session, t);
      }}
    />
  );
}

// Wraps the application: shows the sign-in screen when it is needed, and the application once it is not. It stands
// outside LedgerLook itself, so it must not use the palette or the translator.
export function AccountGate({ children }: { children: ReactNode }) {
  const current = useSyncExternalStore(subscribe, () => phase);
  useEffect(startGate, []);
  if (current === "loading")
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator />
      </View>
    );
  if (current === "sign-in")
    return (
      <LedgerLook>
        <GateSignIn />
      </LedgerLook>
    );
  return <>{children}</>;
}
