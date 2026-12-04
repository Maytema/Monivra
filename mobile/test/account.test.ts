// The account services: the rules of sign-in and of the cloud copy, with a fake server (no network, no phone).
import { test } from "node:test";
import assert from "node:assert/strict";
import { AuthError, type HttpReply, type Transport } from "../src/services/auth/http.ts";
import { isCompleteCode, isStrongEnough, isValidEmail, requestRecovery, signInWithPassword, signUp, updatePassword, needsRenewal, parseSession, requestCode, resendWait, RESEND_COOLDOWN_MS, verifyCode, renew, type Session } from "../src/services/auth/gotrue.ts";
import { loadCopy, loadPlan, saveCopy, saveReasonOf } from "../src/services/auth/cloud.ts";
import { startAction } from "../src/services/auth/start.ts";

const cfg = { url: "https://example.supabase.co/", anonKey: "public-key" };
const NOW = 1_800_000_000_000;

interface Call {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: unknown;
}

// A transport that answers with `reply` (or throws `fail`) and remembers the request.
function server(reply: HttpReply | Error): { transport: Transport; calls: Call[] } {
  const calls: Call[] = [];
  const transport: Transport = async (method, url, headers, body) => {
    calls.push({ method, url, headers, body });
    if (reply instanceof Error) throw reply;
    return reply;
  };
  return { transport, calls };
}

const session = (over: Partial<Session> = {}): Session => ({
  accessToken: "access",
  refreshToken: "refresh",
  expiresAt: NOW + 3_600_000,
  userId: "user-1",
  email: "a@example.com",
  ...over,
});

test("an e-mail address is checked before a code is asked for", () => {
  assert.equal(isValidEmail("name@example.com"), true);
  assert.equal(isValidEmail("  name@example.com "), true);
  assert.equal(isValidEmail("name@example"), false);
  assert.equal(isValidEmail("name example@mail.com"), false);
  assert.equal(isValidEmail(""), false);
  assert.equal(isValidEmail(`${"a".repeat(250)}@x.com`), false);
});

test("a code is six digits", () => {
  assert.equal(isCompleteCode("123456"), true);
  assert.equal(isCompleteCode("12345"), false);
  assert.equal(isCompleteCode("12345a"), false);
  assert.equal(isCompleteCode("1234567"), false);
});

test("the resend wait counts down from one minute", () => {
  assert.equal(resendWait(NOW, NOW), RESEND_COOLDOWN_MS);
  assert.equal(resendWait(NOW, NOW + 20_000), RESEND_COOLDOWN_MS - 20_000);
  assert.equal(resendWait(NOW, NOW + RESEND_COOLDOWN_MS + 1), 0);
});

test("a session is renewed a minute before it ends", () => {
  assert.equal(needsRenewal(session({ expiresAt: NOW + 120_000 }), NOW), false);
  assert.equal(needsRenewal(session({ expiresAt: NOW + 30_000 }), NOW), true);
});

test("the server's answer becomes a session, and a broken answer is refused", () => {
  const s = parseSession({ access_token: "a", refresh_token: "r", expires_in: 3600, user: { id: "u" } }, "e@x.kg", NOW);
  assert.deepEqual(s, { accessToken: "a", refreshToken: "r", expiresAt: NOW + 3_600_000, userId: "u", email: "e@x.kg" });
  assert.throws(() => parseSession({ access_token: "a" }, "e@x.kg", NOW), (e: unknown) => e instanceof AuthError && e.reason === "unexpected");
  assert.throws(() => parseSession(null, "e@x.kg", NOW), AuthError);
});

test("the code is asked for by e-mail, creating the account when it is new, with the public key only", async () => {
  const { transport, calls } = server({ status: 200, body: {} });
  await requestCode(cfg, transport, "a@example.com");
  assert.equal(calls[0]?.url, "https://example.supabase.co/auth/v1/otp");
  assert.deepEqual(calls[0]?.body, { email: "a@example.com", create_user: true });
  assert.equal(calls[0]?.headers.apikey, "public-key");
});

test("a refused request says why: too many tries, or no connection", async () => {
  await assert.rejects(requestCode(cfg, server({ status: 429, body: {} }).transport, "a@example.com"), (e: unknown) => e instanceof AuthError && e.reason === "rate-limited");
  await assert.rejects(requestCode(cfg, server(new Error("offline")).transport, "a@example.com"), (e: unknown) => e instanceof AuthError && e.reason === "network");
});

test("a wrong or expired code is refused as one reason", async () => {
  const { transport } = server({ status: 403, body: { error_code: "otp_expired" } });
  await assert.rejects(verifyCode(cfg, transport, "a@example.com", "000000", NOW), (e: unknown) => e instanceof AuthError && e.reason === "invalid-code");
});

test("a right code gives a session", async () => {
  const { transport, calls } = server({ status: 200, body: { access_token: "a", refresh_token: "r", expires_in: 3600, user: { id: "u" } } });
  const s = await verifyCode(cfg, transport, "a@example.com", "123456", NOW);
  assert.equal(s.userId, "u");
  assert.deepEqual(calls[0]?.body, { type: "email", email: "a@example.com", token: "123456" });
});

test("a session is renewed with its refresh token", async () => {
  const { transport, calls } = server({ status: 200, body: { access_token: "new", refresh_token: "r2", expires_in: 3600, user: { id: "user-1" } } });
  const s = await renew(cfg, transport, session(), NOW);
  assert.equal(s.accessToken, "new");
  assert.equal(calls[0]?.url, "https://example.supabase.co/auth/v1/token?grant_type=refresh_token");
  assert.deepEqual(calls[0]?.body, { refresh_token: "refresh" });
});

test("the cloud copy is saved with the person's token and the automatic flag", async () => {
  const { transport, calls } = server({ status: 200, body: "2026-12-03T00:00:00Z" });
  await saveCopy(cfg, transport, "token-1", "{}", false);
  assert.equal(calls[0]?.url, "https://example.supabase.co/rest/v1/rpc/save_backup");
  assert.equal(calls[0]?.headers.Authorization, "Bearer token-1");
  assert.deepEqual(calls[0]?.body, { p_payload: "{}", p_auto: false });
});

test("an automatic copy refused by the server says that Pro is needed", async () => {
  const { transport } = server({ status: 403, body: { message: "automatic copies need Pro" } });
  await assert.rejects(saveCopy(cfg, transport, "t", "{}", true), (e: unknown) => e instanceof AuthError && e.reason === "pro-required");
  assert.equal(saveReasonOf({ status: 500, body: null }).reason, "unexpected");
});

test("an account without a copy has none to load; with a copy it gets the file", async () => {
  assert.equal(await loadCopy(cfg, server({ status: 200, body: [] }).transport, "t"), null);
  const copy = await loadCopy(cfg, server({ status: 200, body: [{ payload: "{}", updated_at: "2026-12-03T00:00:00Z" }] }).transport, "t");
  assert.deepEqual(copy, { payload: "{}", updatedAt: "2026-12-03T00:00:00Z" });
});

test("the plan is Pro only when the server says so", async () => {
  assert.equal(await loadPlan(cfg, server({ status: 200, body: [{ plan: "pro" }] }).transport, "t"), "pro");
  assert.equal(await loadPlan(cfg, server({ status: 200, body: [{ plan: "free" }] }).transport, "t"), "free");
  assert.equal(await loadPlan(cfg, server({ status: 200, body: [] }).transport, "t"), "free");
});

test("on sign-in the copy and the phone's records decide what happens", () => {
  assert.equal(startAction(false, false), "nothing");
  assert.equal(startAction(false, true), "upload");
  assert.equal(startAction(true, false), "download");
  assert.equal(startAction(true, true), "ask");
});

test("the account gate stands outside LedgerLook, so it must not use the translator or the palette (build 246 crashed at launch)", async () => {
  const { readFileSync } = await import("node:fs");
  const source = readFileSync(new URL("../src/features/account-gate.tsx", import.meta.url), "utf8");
  const gate = source.slice(source.indexOf("export function AccountGate"));
  assert.ok(!/useT\(|usePalette\(|useMoney\(/.test(gate), "AccountGate is drawn outside LedgerLook");
});

test("the account line and the bar above the tabs follow the state of the account", async () => {
  const { syncKind, showSyncBar, syncWhen } = await import("../src/features/sync-status.ts");
  assert.equal(syncKind({ configured: false, signedIn: false, at: null }), "closed");
  assert.equal(syncKind({ configured: true, signedIn: false, at: null }), "out");
  assert.equal(syncKind({ configured: true, signedIn: true, at: null }), "pending");
  assert.equal(syncKind({ configured: true, signedIn: true, at: 1 }), "synced");
  // the bar offers synchronization only to a signed-in account with nothing in the cloud, and only until it is closed
  assert.equal(showSyncBar("pending", false), true);
  assert.equal(showSyncBar("pending", true), false);
  for (const kind of ["closed", "out", "synced"] as const) assert.equal(showSyncBar(kind, false), false);
  const noon = new Date(2026, 11, 4, 12, 0).getTime();
  assert.deepEqual(syncWhen(new Date(2026, 11, 4, 3, 5).getTime(), noon), { day: "today", date: "04.12", time: "03:05" });
  assert.equal(syncWhen(new Date(2026, 11, 3, 23, 59).getTime(), noon).day, "yesterday");
  assert.deepEqual(syncWhen(new Date(2026, 11, 1, 15, 0).getTime(), noon), { day: "date", date: "01.12", time: "15:00" });
});

test("password sign-in sends the password once and returns a session; wrong or unconfirmed are told apart", async () => {
  const good = server({ status: 200, body: { access_token: "a", refresh_token: "r", expires_in: 3600, user: { id: "u" } } });
  const got = await signInWithPassword(cfg, good.transport, "a@example.com", "secret-pass", NOW);
  assert.equal(got.userId, "u");
  assert.match(good.calls[0]!.url, /grant_type=password$/);
  assert.deepEqual(good.calls[0]!.body, { email: "a@example.com", password: "secret-pass" });
  const wrong = server({ status: 400, body: { error_code: "invalid_credentials" } });
  await assert.rejects(signInWithPassword(cfg, wrong.transport, "a@example.com", "x", NOW), (e: AuthError) => e.reason === "wrong-password");
  const open = server({ status: 400, body: { error_code: "email_not_confirmed" } });
  await assert.rejects(signInWithPassword(cfg, open.transport, "a@example.com", "x", NOW), (e: AuthError) => e.reason === "unconfirmed");
  await assert.rejects(signInWithPassword(cfg, server({ status: 429, body: null }).transport, "a@example.com", "x", NOW), (e: AuthError) => e.reason === "rate-limited");
  await assert.rejects(signInWithPassword(cfg, server(new Error("offline")).transport, "a@example.com", "x", NOW), (e: AuthError) => e.reason === "network");
});

test("sign-up waits for the code; a registered address and a weak password are refused", async () => {
  const fresh = server({ status: 200, body: { id: "u", identities: [{ id: "1" }] } });
  assert.equal(await signUp(cfg, fresh.transport, "a@example.com", "long-enough", NOW), null);
  assert.match(fresh.calls[0]!.url, /\/auth\/v1\/signup$/);
  const taken = server({ status: 200, body: { id: "u", identities: [] } });
  await assert.rejects(signUp(cfg, taken.transport, "a@example.com", "long-enough", NOW), (e: AuthError) => e.reason === "email-taken");
  const direct = server({ status: 200, body: { access_token: "a", refresh_token: "r", expires_in: 60, user: { id: "u" } } });
  assert.equal((await signUp(cfg, direct.transport, "a@example.com", "long-enough", NOW))?.accessToken, "a");
  const weak = server({ status: 422, body: { error_code: "weak_password" } });
  await assert.rejects(signUp(cfg, weak.transport, "a@example.com", "x", NOW), (e: AuthError) => e.reason === "weak-password");
});

test("the code of a new account and of a recovery is checked with its own kind", async () => {
  const ok = server({ status: 200, body: { access_token: "a", refresh_token: "r", expires_in: 3600, user: { id: "u" } } });
  await verifyCode(cfg, ok.transport, "a@example.com", "123456", NOW, "signup");
  await verifyCode(cfg, ok.transport, "a@example.com", "123456", NOW, "recovery");
  await verifyCode(cfg, ok.transport, "a@example.com", "123456", NOW);
  assert.deepEqual(ok.calls.map((c) => (c.body as { type: string }).type), ["signup", "recovery", "email"]);
});

test("recovery gives the same answer for any address; a new password is set with the session", async () => {
  await requestRecovery(cfg, server({ status: 200, body: {} }).transport, "a@example.com");
  await requestRecovery(cfg, server({ status: 400, body: { error_code: "validation_failed" } }).transport, "nobody@example.com");
  await assert.rejects(requestRecovery(cfg, server({ status: 429, body: null }).transport, "a@example.com"), (e: AuthError) => e.reason === "rate-limited");
  const put = server({ status: 200, body: {} });
  await updatePassword(cfg, put.transport, session(), "another-pass");
  assert.equal(put.calls[0]!.method, "PUT");
  assert.equal(put.calls[0]!.headers.Authorization, "Bearer access");
  await assert.rejects(updatePassword(cfg, server({ status: 422, body: { error_code: "same_password" } }).transport, session(), "same-pass-1"), (e: AuthError) => e.reason === "same-password");
});

test("a password has at least eight characters", () => {
  assert.equal(isStrongEnough("1234567"), false);
  assert.equal(isStrongEnough("12345678"), true);
  assert.equal(isStrongEnough("x".repeat(73)), false);
});
