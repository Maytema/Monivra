// The daily cloud copy: once a day, at 22:00 or later, the copy on the server is updated when the data changed since
// the last one sent. One copy per account (the server replaces it), so nothing piles up. Runs from the background task.
// Only with the automatic copy switched on, and the server accepts it only for a subscription.
import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { appStore } from "./app-store.ts";
import { authConfig } from "./auth-config.ts";
import { httpTransport } from "./auth-http.ts";
import { readAutoCopy, usableSession, writeAutoCopy, writeLastSync } from "./auth-session.ts";
import { AuthError } from "../services/auth/http.ts";
import { saveCopy } from "../services/auth/cloud.ts";
import { DAILY_BACKUP_AT } from "../data/backups.ts";

const DAY_KEY = "monivra.account.cloudDay"; // the day the check was done
const HASH_KEY = "monivra.account.cloudHash"; // fingerprint of the data last sent

export async function dailyCloudCopy(): Promise<void> {
  if (!authConfig || !(await readAutoCopy())) return;
  const store = appStore();
  const state = store.getState();
  if (state.status !== "ready" || store.env.clock.time() < DAILY_BACKUP_AT) return;
  const day = store.env.clock.today();
  if ((await SecureStore.getItemAsync(DAY_KEY)) === day) return;
  // The fingerprint leaves out the list of backups, which is not part of the copy.
  const fingerprint = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, JSON.stringify({ ...state.data, backups: [] }));
  if ((await SecureStore.getItemAsync(HASH_KEY)) !== fingerprint) {
    const session = await usableSession(authConfig);
    if (!session) return; // signed out: the check runs again at the next run of the task
    try {
      await saveCopy(authConfig, httpTransport, session.accessToken, store.exportDataFile(), true);
    } catch (failure) {
      // Without a subscription the automatic copy is switched off; the person can switch it on after subscribing.
      if (failure instanceof AuthError && failure.reason === "pro-required") await writeAutoCopy(false);
      throw failure;
    }
    await SecureStore.setItemAsync(HASH_KEY, fingerprint);
    await writeLastSync(Date.now());
  }
  await SecureStore.setItemAsync(DAY_KEY, day);
}
