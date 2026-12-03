// Settings → Account and cloud. Sign-in, the copy by hand, loading it, automatic copies (Pro), sign-out.
// Everything here is optional: the application works the same without an account.
import { useEffect, useState } from "react";
import { authConfig } from "../platform/auth-config.ts";
import { httpTransport } from "../platform/auth-http.ts";
import { readAutoCopy, readSession, usableSession } from "../platform/auth-session.ts";
import { appStore } from "../platform/app-store.ts";
import { useT } from "../ui/app-context.tsx";
import { confirmDialog, toast } from "../ui/dialogs.tsx";
import { Footnote, SettingRow, SwitchRow } from "../ui/rows.tsx";
import { AuthError } from "../services/auth/http.ts";
import { loadCopy, loadPlan, saveCopy, type Plan } from "../services/auth/cloud.ts";
import { type Session } from "../services/auth/gotrue.ts";
import { accountMessage } from "./account-messages.ts";
import { settleAfterSignIn, setAutoCopy, signInLayer, signOutHere } from "./account-gate.tsx";

const fail = (error: unknown) => (error instanceof AuthError ? error.reason : "unexpected");

export function CloudSettings() {
  const t = useT();
  const [session, setSession] = useState<Session | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [auto, setAuto] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    void Promise.all([readSession(), readAutoCopy()]).then(([s, on]) => {
      setSession(s);
      setAuto(on);
      setReady(true);
    });
  }, []);

  // The plan is read from the server each time the screen opens with a session.
  useEffect(() => {
    const cfg = authConfig;
    if (!session || !cfg) return;
    void (async () => {
      const current = await usableSession(cfg);
      if (!current) return;
      setPlan(await loadPlan(cfg, httpTransport, current.accessToken).catch(() => "free" as const));
    })();
  }, [session]);

  if (!ready) return null;

  const notConfigured = !authConfig;
  const pro = plan === "pro";

  const saveNow = async () => {
    if (!authConfig || !session) return;
    try {
      const current = (await usableSession(authConfig)) ?? session;
      await saveCopy(authConfig, httpTransport, current.accessToken, appStore().exportDataFile(), false);
      toast(t.t("Saved to the cloud."));
    } catch (error) {
      toast(t.t(accountMessage(fail(error))));
    }
  };

  const loadNow = () => {
    const cfg = authConfig;
    if (!cfg || !session) return;
    confirmDialog(
      t.t("Replace the data on this phone?"),
      () => {
        void (async () => {
          try {
            const current = (await usableSession(cfg)) ?? session;
            const copy = await loadCopy(cfg, httpTransport, current.accessToken);
            if (!copy) return toast(t.t(accountMessage("no-copy")));
            const store = appStore();
            store.createBackup("safety");
            store.importDataFile(copy.payload);
            toast(t.t("Data from the cloud is on this phone."));
          } catch (error) {
            toast(t.t(accountMessage(fail(error))));
          }
        })();
      },
      true,
      t.t("Load"),
      t.t("The data on this phone will be replaced by the copy in the cloud. A local backup is made first."),
    );
  };

  const signOut = () =>
    confirmDialog(
      t.t("Sign out on this phone?"),
      () => {
        void signOutHere().then(() => {
          setSession(null);
          setAuto(false);
          toast(t.t("Signed out. The data stays on this phone."));
        });
      },
      true,
      t.t("Sign out"),
      t.t("The copy in the cloud stays. Sign in again to use it."),
    );

  const signIn = () =>
    signInLayer((signed) => {
      setSession(signed);
      void settleAfterSignIn(signed, t);
    });

  return (
    <>
      {notConfigured ? (
        <SettingRow title="Your account" caption={t.t(accountMessage("not-configured"))} chevron={false} />
      ) : session ? (
        <>
          <SettingRow title="Your account" caption={session.email} chevron={false} />
          {pro ? (
            <SwitchRow
              label="Automatic copies"
              hint="A copy is saved after changes, once a change has settled."
              value={auto}
              onChange={(on) => {
                setAuto(on);
                setAutoCopy(on);
              }}
            />
          ) : (
            <SettingRow title="Automatic copies" caption="Available in Pro" chevron={false} />
          )}
          <SettingRow title="Save to the cloud" caption="Save a copy of the data now" onPress={() => void saveNow()} chevron={false} />
          <SettingRow title="Load from the cloud" caption="Replace the data on this phone with the copy" onPress={loadNow} chevron={false} />
          <SettingRow title="Sign out" caption="The data stays on this phone" onPress={signOut} chevron={false} />
        </>
      ) : (
        <SettingRow title="Sign in" caption="Keep a copy of your data and restore it on another phone" onPress={signIn} chevron={false} />
      )}
      <Footnote>{t.t("The copy is kept on the account server and is visible only to you. Data stays on this phone in any case.")}</Footnote>
    </>
  );
}
