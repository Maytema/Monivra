// The account on this phone: the session tokens and the choices made at sign-in. Kept in the system keystore
// (expo-secure-store), never in the ledger, so a data file or a backup never carries them.
import * as SecureStore from "expo-secure-store";
import { renew, needsRenewal, type Session } from "../services/auth/gotrue.ts";
import type { AuthConfig, Transport } from "../services/auth/http.ts";
import { httpTransport } from "./auth-http.ts";

const SESSION_KEY = "monivra.account.session";
const CHOICE_KEY = "monivra.account.choice";
const AUTO_KEY = "monivra.account.auto";
const SYNCED_KEY = "monivra.account.synced";
const BAR_KEY = "monivra.account.bar";

// The screens that show the account (the line in More, the bar above the tabs) listen here, so they change at once
// when the person signs in or out, or a copy is saved, without waiting for a tab to be opened again.
const listeners = new Set<() => void>();
export function subscribeAccount(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
function accountChanged(): void {
  for (const listener of [...listeners]) listener();
}

// The bar "start synchronization" above the tabs: closed by the person, it stays closed until the next sign-in.
export async function readSyncBarClosed(): Promise<boolean> {
  return (await SecureStore.getItemAsync(BAR_KEY).catch(() => null)) === "closed";
}

export async function closeSyncBar(): Promise<void> {
  await SecureStore.setItemAsync(BAR_KEY, "closed");
  accountChanged();
}

// When the cloud copy was last saved or loaded on this phone (ms since 1970), for the sync line in More.
export async function readLastSync(): Promise<number | null> {
  const text = await SecureStore.getItemAsync(SYNCED_KEY).catch(() => null);
  const at = text ? Number(text) : NaN;
  return Number.isFinite(at) ? at : null;
}

export async function writeLastSync(at: number): Promise<void> {
  await SecureStore.setItemAsync(SYNCED_KEY, String(at));
  accountChanged();
}

export async function readSession(): Promise<Session | null> {
  try {
    const text = await SecureStore.getItemAsync(SESSION_KEY);
    return text ? (JSON.parse(text) as Session) : null;
  } catch {
    return null;
  }
}

export async function writeSession(session: Session | null): Promise<void> {
  if (session) await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(session));
  else {
    await SecureStore.deleteItemAsync(SESSION_KEY);
    await SecureStore.deleteItemAsync(BAR_KEY).catch(() => undefined);
    await SecureStore.deleteItemAsync(SYNCED_KEY).catch(() => undefined);
  }
  accountChanged();
}

// "guest": the person chose to use the application without an account, so the sign-in screen is not shown again.
export async function readGuestChoice(): Promise<boolean> {
  return (await SecureStore.getItemAsync(CHOICE_KEY).catch(() => null)) === "guest";
}

export async function writeGuestChoice(): Promise<void> {
  await SecureStore.setItemAsync(CHOICE_KEY, "guest");
}

// Automatic copies are a choice of this phone (a device setting, not part of the ledger).
export async function readAutoCopy(): Promise<boolean> {
  return (await SecureStore.getItemAsync(AUTO_KEY).catch(() => null)) === "on";
}

export async function writeAutoCopy(on: boolean): Promise<void> {
  if (on) await SecureStore.setItemAsync(AUTO_KEY, "on");
  else await SecureStore.deleteItemAsync(AUTO_KEY);
}

// The session with a token that is good for the next request: renewed when it is about to end. A session that
// cannot be renewed is kept as it is; the request then fails and the person is asked to sign in again.
export async function usableSession(cfg: AuthConfig, transport: Transport = httpTransport, now = Date.now()): Promise<Session | null> {
  const session = await readSession();
  if (!session || !needsRenewal(session, now)) return session;
  try {
    const fresh = await renew(cfg, transport, session, now);
    await writeSession(fresh);
    return fresh;
  } catch {
    return session;
  }
}
