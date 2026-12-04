// The application's state and the only way to change the ledger. The database is the source of truth;
// the store keeps the ledger in memory for the screens. Every command runs on a working copy
// (LedgerTx), is written to the database in one transaction, and only then becomes the new state —
// so the screens never show something that was not stored.
import { LedgerTx, applyChange, isEmptyChange } from "../domain/change.ts";
import { completeData, createEmptyData, createStarterData, findDataProblem, readDataFile, writeDataFile } from "../domain/datafile.ts";
import type { Env } from "../domain/env.ts";
import { DomainError } from "../domain/errors.ts";
import { afterDeletion, DELETIONS, planRestore, type ConflictWay, type DeletionWay, type RestoreMode, type RestoreSummary, type ScheduledWay } from "../domain/restore.ts";
import { postDue, settleMissed } from "../domain/scheduled.ts";
import type { LedgerData } from "../domain/types.ts";
import { addBackup, DAILY_BACKUP_AT, deleteAllBackups, listBackups, readBackup, type BackupInfo, type BackupReason } from "../data/backups.ts";
export type { BackupInfo } from "../data/backups.ts";
import { loadLedger, persistChange, persistChangeAsync, replaceLedger, replaceLedgerAsync, Cancelled, type Step } from "../data/repository.ts";
import { DatabaseTooNew, inTransaction, migrate, type SqlDriver } from "../data/schema.ts";
import { RATE_PROVIDERS, type Fetcher } from "../services/rates/providers.ts";
import { refreshRates, shouldRefresh, type RateUpdateState } from "../services/rates/refresh.ts";

// The version of the application: set once at start from the installed build (app/_layout.tsx), so every place that shows
// or writes it (the menu, the information pages, data files, backups) reads the same one. The default is for tests.
export let APP_VERSION = "0.0.0";
export function setAppVersion(version: string): void {
  APP_VERSION = version;
}

// What a listener may ask to hear about. A change of the ledger is told only to the listeners of the channels it touched, so a tap
// on the eye (mask) wakes the ones that draw masked figures and no page that draws rows (ops), accounts and the like (refs) or
// the look. A listener without channels hears every change (it reads the whole state).
export type Channel = "mask" | "look" | "ops" | "refs";
const MASK_KEYS = new Set(["hidden", "hiddenValues"]);
// The channels in which `next` differs from `prev`; null when the states are not two states of one open ledger (everyone hears it).
export function changedChannels(prev: AppState, next: AppState): Set<Channel> | null {
  if (prev.status !== next.status || (next.status !== "ready" && next.status !== "welcome") || (prev.status !== "ready" && prev.status !== "welcome")) return null;
  const a = prev.data;
  const b = next.data;
  const out = new Set<Channel>();
  if (a.ops !== b.ops || a.scheduled !== b.scheduled) out.add("ops");
  if (a.accounts !== b.accounts || a.categories !== b.categories || a.tags !== b.tags || a.budgets !== b.budgets || a.rates !== b.rates || a.backups !== b.backups) out.add("refs");
  if (a.settings !== b.settings) {
    const x = a.settings as unknown as Record<string, unknown>;
    const y = b.settings as unknown as Record<string, unknown>;
    for (const key of new Set([...Object.keys(x), ...Object.keys(y)])) {
      if (x[key] === y[key]) continue;
      out.add(MASK_KEYS.has(key) ? "mask" : "look");
    }
  }
  return out;
}

export type AppState =
  | { status: "loading" }
  // The stored data could not be opened (`tooNew`: written by a newer version of the application).
  | { status: "failed"; error: string; tooNew: boolean }
  | { status: "welcome"; data: LedgerData }
  | { status: "ready"; data: LedgerData; revision: number; posted: string[] };

export type { Step };
export interface Store {
  getState(): AppState;
  // Without `channels` the listener hears every change.
  subscribe(listener: () => void, channels?: Channel[]): () => void;
  open(): void;
  begin(start: "empty" | "starter", translate: (s: string) => string, preset?: { currency?: string; numberFormat?: string }): void;
  run<T>(command: (tx: LedgerTx, env: Env) => T): T;
  postDueNow(): string[];
  // Remembers operations that were posted by the application, until the person has seen them.
  notePosted(ids: string[]): void;
  forgetPosted(): void;
  importDataFile(text: string): { accounts: number; ops: number; scheduled: number };
  // A data file (the cloud copy) merged into or replacing the data here, with the same safety backup as a restore.
  restoreFromFile(text: string, options: { mode: RestoreMode; scheduled: ScheduledWay; conflicts: ConflictWay }): Promise<RestoreSummary>;
  exportDataFile(): string;
  // Saved backups (newest first), one backup's data, making one, restoring, deleting.
  backups(): BackupInfo[];
  backupData(id: string): LedgerData | null;
  createBackup(reason?: BackupReason): BackupInfo;
  dailyBackup(): BackupInfo | null;
  restore(incoming: LedgerData, options: { mode: RestoreMode; scheduled: ScheduledWay; conflicts: ConflictWay; safety?: boolean }): RestoreSummary;
  // The same, a chunk at a time: the screen is drawn and touches are handled between chunks, `progress` says what is being written,
  // `signal` cancels (rolled back, nothing changes; the Cancelled error). While it runs every other command is refused (`busy`).
  restoreAsync(
    incoming: LedgerData,
    options: { mode: RestoreMode; scheduled: ScheduledWay; conflicts: ConflictWay; safety?: boolean },
    control?: { signal?: AbortSignal; progress?: (step: Step) => void; pause?: () => Promise<void>; chunk?: number },
  ): Promise<RestoreSummary>;
  // A command whose change is written a chunk at a time (an import of many rows); cancel rolls the whole change back.
  runAsync<T>(command: (tx: LedgerTx, env: Env) => T, control?: { signal?: AbortSignal; progress?: (step: Step) => void; pause?: () => Promise<void>; chunk?: number }): Promise<T>;
  busy(): boolean;
  deleteData(way: DeletionWay, options?: { backup?: boolean }): void;
  // Recovery when the stored data cannot be opened: the newest saved backup that is whole, bringing data
  // back (in place, or in a fresh database when the old one cannot be written), starting empty.
  newestWholeBackup(): { at: string; data: LedgerData } | null;
  recoverWith(data: LedgerData): void;
  startEmpty(): void;
  updateRates(fetcher: Fetcher, force?: boolean): Promise<RateUpdateState | null>;
  env: Env;
}

// `setAside` puts an unreadable database file aside (kept, not deleted) and opens a fresh one.
export function createStore(firstDb: SqlDriver, env: Env, language: () => string, setAside?: () => SqlDriver): Store {
  let db = firstDb;
  let state: AppState = { status: "loading" };
  const listeners = new Map<() => void, Channel[] | undefined>();
  const set = (next: AppState) => {
    const changed = changedChannels(state, next);
    state = next;
    for (const [listener, channels] of [...listeners]) {
      if (changed && channels && !channels.some((c) => changed.has(c))) continue;
      listener();
    }
  };
  const ready = (data: LedgerData, posted: string[] = []) =>
    set({ status: "ready", data, revision: state.status === "ready" ? state.revision + 1 : 1, posted });
  const current = (): LedgerData => {
    if (state.status !== "ready") throw new Error("the ledger is not open");
    return state.data;
  };

  const backupsChanged = () => {
    // The list of backups is not part of the ledger; screens that show it listen for a new revision.
    if (state.status === "ready") set({ ...state, revision: state.revision + 1 });
  };
  // Settings of this phone that a restore never takes from elsewhere: the PIN lives in the phone's
  // keystore, so the switch that says it is on must keep saying what the keystore holds.
  const keepDeviceSettings = (next: LedgerData, now: LedgerData): LedgerData => ({
    ...next,
    settings: { ...next.settings, pin: now.settings.pin, biometric: now.settings.biometric, lockDelay: now.settings.lockDelay },
  });
  const replaceAll = (next: LedgerData) => {
    replaceLedger(db, next, env.clock.nowIso());
    ready(loadLedger(db) ?? next);
  };

  // Set while a restore writes chunk by chunk: nothing else may write to the database (it would join the transaction).
  let locked = false;
  const store: Store = {
    env,
    busy: () => locked,
    getState: () => state,
    subscribe(listener, channels) {
      listeners.set(listener, channels);
      return () => listeners.delete(listener);
    },

    open() {
      try {
        migrate(db);
        const data = loadLedger(db);
        if (!data) set({ status: "welcome", data: createEmptyData(language()) });
        else {
          ready(data);
          store.postDueNow();
        }
      } catch (error) {
        set({ status: "failed", error: error instanceof Error ? error.message : String(error), tooNew: error instanceof DatabaseTooNew });
      }
    },

    begin(start, translate, preset) {
      const data = start === "starter" ? createStarterData(language(), translate, env.newId, preset) : createEmptyData(language());
      replaceLedger(db, data, env.clock.nowIso());
      ready(loadLedger(db) ?? data);
    },

    run(command) {
      if (locked) throw new DomainError("Another operation is still running");
      const before = current();
      const tx = new LedgerTx(before);
      const result = command(tx, env);
      if (isEmptyChange(tx.change)) return result;
      const next = applyChange(before, tx.change);
      persistChange(db, tx.change, next, env.clock.nowIso());
      ready(next, state.status === "ready" ? state.posted : []);
      return result;
    },

    async runAsync(command, control = {}) {
      if (locked) throw new DomainError("Another operation is still running");
      locked = true;
      try {
        const before = current();
        const tx = new LedgerTx(before);
        const result = command(tx, env);
        if (isEmptyChange(tx.change)) return result;
        const next = applyChange(before, tx.change);
        const wait = control.pause ?? (() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
        await wait();
        await persistChangeAsync(db, tx.change, next, env.clock.nowIso(), { ...control, pause: wait });
        ready(next, state.status === "ready" ? state.posted : []);
        return result;
      } finally {
        locked = false;
      }
    },

    // Posts what came due (at start, when the app comes back, every minute while open).
    postDueNow() {
      if (state.status !== "ready" || locked) return [];
      const { posted } = store.run((tx) => postDue(tx, env));
      if (posted.length && state.status === "ready") set({ ...state, posted: [...state.posted, ...posted] });
      return posted;
    },

    notePosted(ids) {
      if (ids.length && state.status === "ready") set({ ...state, posted: [...state.posted, ...ids] });
    },

    forgetPosted() {
      if (state.status === "ready" && state.posted.length) set({ ...state, posted: [] });
    },

    async restoreFromFile(text, options) {
      const { data } = readDataFile(text, language());
      return store.restoreAsync(data, { ...options, safety: true });
    },

    // Replaces everything with a data file, verified record by record before it is kept.
    importDataFile(text) {
      const { data } = readDataFile(text, language());
      const counts = replaceLedger(db, data, env.clock.nowIso());
      ready(loadLedger(db) ?? data);
      store.postDueNow();
      return counts;
    },

    exportDataFile() {
      return writeDataFile(current(), { app: "Monivra", build: APP_VERSION, exportedAt: env.clock.nowIso() });
    },

    backups: () => listBackups(db),
    backupData: (id) => readBackup(db, id),

    createBackup(reason = "manual") {
      const info = addBackup(db, { id: env.newId(), at: env.clock.nowIso(), day: env.clock.today(), reason, build: APP_VERSION, schema: 1 }, current());
      backupsChanged();
      return info;
    },

    // The daily backup, when "Save locally" is on: once a day, at 22:00 or later, and only when the data changed since the
    // newest backup. The background task calls it, so it runs even when the application is closed.
    dailyBackup() {
      if (state.status !== "ready" || locked || !state.data.settings.autoBackup) return null;
      if (env.clock.time() < DAILY_BACKUP_AT) return null;
      const day = env.clock.today();
      if (listBackups(db).some((b) => b.day === day && b.reason === "auto")) return null;
      const newest = listBackups(db)[0];
      if (newest) {
        const saved = readBackup(db, newest.id);
        if (saved && JSON.stringify(saved) === JSON.stringify({ ...state.data, backups: [] })) return null;
      }
      return store.createBackup("auto");
    },

    // Brings data back from a backup or a data file (`incoming` checked beforehand). The plan is
    // checked as a whole before anything changes; `safety` makes a backup of the data first.
    restore(incoming, { mode, scheduled, conflicts, safety = true }) {
      const before = current();
      const plan = planRestore(before, incoming, { mode, scheduled, conflicts });
      if (plan.problem) throw new DomainError("This file has a record that does not pass the checks, so it cannot be restored.");
      if (safety) store.createBackup("safety");
      replaceAll(keepDeviceSettings(plan.next, before));
      if (scheduled === "skip") {
        const day = env.clock.today();
        const due = current().scheduled.filter((x) => x.date <= day).map((x) => x.id);
        if (due.length) store.run((tx) => due.forEach((id) => settleMissed(tx, id, false, env)));
      }
      store.postDueNow();
      return plan.summary;
    },

    async restoreAsync(incoming, { mode, scheduled, conflicts, safety = true }, { signal, progress, pause, chunk } = {}) {
      if (locked) throw new DomainError("Another operation is still running");
      locked = true;
      let summary: RestoreSummary;
      try {
        const before = current();
        const plan = planRestore(before, incoming, { mode, scheduled, conflicts });
        summary = plan.summary;
        if (plan.problem) throw new DomainError("This file has a record that does not pass the checks, so it cannot be restored.");
        const wait = pause ?? (() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
        await wait();
        if (signal?.aborted) throw new Cancelled();
        if (safety) store.createBackup("safety");
        await wait();
        const stored = await replaceLedgerAsync(db, keepDeviceSettings(plan.next, before), env.clock.nowIso(), { signal, progress, pause: wait, chunk });
        ready(stored.back);
      } finally {
        locked = false;
      }
      const state0 = current();
      if (scheduled === "skip") {
        const day = env.clock.today();
        const due = state0.scheduled.filter((x) => x.date <= day).map((x) => x.id);
        if (due.length) store.run((tx) => due.forEach((id) => settleMissed(tx, id, false, env)));
      }
      store.postDueNow();
      return summary;
    },

    deleteData(way, { backup = false } = {}) {
      const rule = DELETIONS[way];
      const before = current();
      if (backup && rule.backup) store.createBackup("safety");
      if (way === "backups" || way === "everything") deleteAllBackups(db);
      if (way !== "backups") {
        const empty = createEmptyData(language());
        replaceAll(way === "everything" ? empty : keepDeviceSettings(afterDeletion(way, before, empty), before));
      } else backupsChanged();
    },

    newestWholeBackup() {
      try {
        for (const b of listBackups(db)) {
          const data = readBackup(db, b.id);
          if (data && !findDataProblem(data)) return { at: b.at, data: completeData(data as unknown as Record<string, unknown>, language()) };
        }
      } catch {
        // The backups are as unreadable as the rest: there is none to offer.
      }
      return null;
    },

    recoverWith(data) {
      if (state.status === "ready") throw new Error("the ledger is open");
      if (state.status === "failed" && state.tooNew) throw new DomainError("The data was saved by a newer version of the application. Update the application.");
      const write = () => {
        migrate(db);
        replaceLedger(db, data, env.clock.nowIso());
      };
      try {
        write();
      } catch (error) {
        if (!setAside) throw error;
        db = setAside();
        write();
      }
      ready(loadLedger(db) ?? data);
      store.postDueNow();
    },

    startEmpty() {
      if (state.status === "failed" && state.tooNew) throw new DomainError("The data was saved by a newer version of the application. Update the application.");
      if (setAside) db = setAside();
      else
        inTransaction(db, () => {
          for (const table of ["operation", "scheduled_payment", "budget", "category", "account", "tag", "setting", "rate", "tombstone"]) db.run(`DELETE FROM ${table}`);
        });
      migrate(db);
      set({ status: "welcome", data: createEmptyData(language()) });
    },

    // Asks the rate sources when it is time (or when forced). Failure changes nothing but the note
    // of the last attempt.
    async updateRates(fetcher, force = false) {
      if (state.status !== "ready") return null;
      const data = state.data;
      const previous = (data.settings.rateUpdate as RateUpdateState | undefined) ?? null;
      if (!force && (!data.settings.autoRates || !shouldRefresh(previous, Date.now()))) return null;
      const result = await refreshRates({
        providers: RATE_PROVIDERS,
        fetcher,
        current: data.rates,
        keptByHand: data.settings.fixedRates ?? [],
        previous,
        now: env.clock.nowIso,
      });
      store.run((tx) => {
        if (result.state.ok) tx.setRates(result.rates);
        tx.setSettings({ rateUpdate: result.state });
      });
      return result.state;
    },
  };
  return store;
}
