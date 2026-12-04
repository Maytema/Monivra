// Sign-in to the account server (Supabase Auth): e-mail and password, or a one-time code sent to e-mail.
// The phone never keeps a password: it is sent once and the server stores only a hash. The codes are checked by the
// server too: short life, a limit on how often they are sent and tried.
import { AuthError, baseHeaders, send, trimmedUrl, type AuthConfig, type HttpReply, type Transport } from "./http.ts";

export const CODE_LENGTH = 6;
export const RESEND_COOLDOWN_MS = 60_000;
// The access token is renewed this long before it ends, so a request never leaves with a token that expires on the way.
const RENEW_BEFORE_MS = 60_000;

export interface Session {
  accessToken: string;
  refreshToken: string;
  // When the access token ends (ms since 1970).
  expiresAt: number;
  userId: string;
  email: string;
}

export const isValidEmail = (value: string): boolean => {
  const v = value.trim();
  return v.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
};

export const MIN_PASSWORD = 8;
export const isStrongEnough = (value: string): boolean => value.length >= MIN_PASSWORD && value.length <= 72;

export const isCompleteCode = (value: string): boolean => new RegExp(`^\\d{${CODE_LENGTH}}$`).test(value);

// Milliseconds until the person may ask for a new code (0 when they may ask now).
export const resendWait = (sentAt: number, now: number): number => Math.max(0, sentAt + RESEND_COOLDOWN_MS - now);

export const needsRenewal = (session: Session, now: number): boolean => session.expiresAt - RENEW_BEFORE_MS <= now;

export function parseSession(body: unknown, email: string, now: number): Session {
  const b = body as { access_token?: unknown; refresh_token?: unknown; expires_in?: unknown; user?: { id?: unknown } } | null;
  if (!b || typeof b.access_token !== "string" || typeof b.refresh_token !== "string" || typeof b.expires_in !== "number" || typeof b.user?.id !== "string")
    throw new AuthError("unexpected");
  return { accessToken: b.access_token, refreshToken: b.refresh_token, expiresAt: now + b.expires_in * 1000, userId: b.user.id, email };
}

// The server's own name for what went wrong ("invalid_credentials", "email_not_confirmed", ...).
const errorCode = (reply: HttpReply): string => {
  const b = reply.body as { error_code?: unknown; code?: unknown } | null;
  return typeof b?.error_code === "string" ? b.error_code : typeof b?.code === "string" ? b.code : "";
};

export type Context = "send" | "verify" | "login" | "signup" | "update";

// Turns a refused request into the reason the screen can say in plain words.
export function reasonOf(reply: HttpReply, context: Context): AuthError {
  if (reply.status === 429) return new AuthError("rate-limited");
  const code = errorCode(reply);
  if (code === "weak_password") return new AuthError("weak-password");
  if (code === "same_password") return new AuthError("same-password");
  if (context === "verify" && (reply.status === 400 || reply.status === 403 || reply.status === 401)) return new AuthError("invalid-code");
  if (context === "login" && code === "email_not_confirmed") return new AuthError("unconfirmed");
  if (context === "login" && (reply.status === 400 || reply.status === 401)) return new AuthError("wrong-password");
  if (context === "signup" && (code === "user_already_exists" || code === "email_exists")) return new AuthError("email-taken");
  return new AuthError("unexpected");
}

const ok = (reply: HttpReply): boolean => reply.status >= 200 && reply.status <= 299;

export async function requestCode(cfg: AuthConfig, transport: Transport, email: string): Promise<void> {
  const reply = await send(transport, "POST", `${trimmedUrl(cfg)}/auth/v1/otp`, baseHeaders(cfg), { email, create_user: true });
  if (reply.status < 200 || reply.status > 299) throw reasonOf(reply, "send");
}

// What a code was sent for: signing in, confirming a new account, or setting a new password.
export type CodeKind = "email" | "signup" | "recovery";

export async function verifyCode(cfg: AuthConfig, transport: Transport, email: string, code: string, now: number, kind: CodeKind = "email"): Promise<Session> {
  const reply = await send(transport, "POST", `${trimmedUrl(cfg)}/auth/v1/verify`, baseHeaders(cfg), { type: kind, email, token: code });
  if (reply.status < 200 || reply.status > 299) throw reasonOf(reply, "verify");
  return parseSession(reply.body, email, now);
}

export async function renew(cfg: AuthConfig, transport: Transport, session: Session, now: number): Promise<Session> {
  const reply = await send(transport, "POST", `${trimmedUrl(cfg)}/auth/v1/token?grant_type=refresh_token`, baseHeaders(cfg), { refresh_token: session.refreshToken });
  if (reply.status < 200 || reply.status > 299) throw new AuthError("unexpected");
  return parseSession(reply.body, session.email, now);
}

// Ends the session on the server. Whatever the answer, the phone forgets the session (the caller does that).
export async function endSession(cfg: AuthConfig, transport: Transport, session: Session): Promise<void> {
  try {
    await send(transport, "POST", `${trimmedUrl(cfg)}/auth/v1/logout`, baseHeaders(cfg, session.accessToken));
  } catch {
    // The phone still signs out; the token ends on its own.
  }
}

// Sign-in with e-mail and password.
export async function signInWithPassword(cfg: AuthConfig, transport: Transport, email: string, password: string, now: number): Promise<Session> {
  const reply = await send(transport, "POST", `${trimmedUrl(cfg)}/auth/v1/token?grant_type=password`, baseHeaders(cfg), { email, password });
  if (!ok(reply)) throw reasonOf(reply, "login");
  return parseSession(reply.body, email, now);
}

// Creates the account. The server sends a code to the e-mail; the account works after the code is entered
// (`verifyCode` with kind "signup"). A server set not to ask for confirmation answers with a session at once.
// For an address that is already registered the server answers as if it had created it (so that nobody can learn
// who has an account by trying); it is told apart here by the empty list of identities.
export async function signUp(cfg: AuthConfig, transport: Transport, email: string, password: string, now: number): Promise<Session | null> {
  const reply = await send(transport, "POST", `${trimmedUrl(cfg)}/auth/v1/signup`, baseHeaders(cfg), { email, password });
  if (!ok(reply)) throw reasonOf(reply, "signup");
  const b = reply.body as { access_token?: unknown; identities?: unknown; user?: { identities?: unknown } } | null;
  if (b && typeof b.access_token === "string") return parseSession(reply.body, email, now);
  const identities = b?.identities ?? b?.user?.identities;
  if (Array.isArray(identities) && identities.length === 0) throw new AuthError("email-taken");
  return null;
}

// Sends a code for a new password. The answer is the same for an address that has no account.
export async function requestRecovery(cfg: AuthConfig, transport: Transport, email: string): Promise<void> {
  const reply = await send(transport, "POST", `${trimmedUrl(cfg)}/auth/v1/recover`, baseHeaders(cfg), { email });
  if (reply.status === 429) throw new AuthError("rate-limited");
  if (!ok(reply) && reply.status !== 400 && reply.status !== 404 && reply.status !== 422) throw new AuthError("unexpected");
}

// Sets the password of a signed-in account (after the recovery code, or from the profile).
export async function updatePassword(cfg: AuthConfig, transport: Transport, session: Session, password: string): Promise<void> {
  const reply = await send(transport, "PUT", `${trimmedUrl(cfg)}/auth/v1/user`, baseHeaders(cfg, session.accessToken), { password });
  if (!ok(reply)) throw reasonOf(reply, "update");
}

// Sends the confirmation code of a new account again.
export async function resendSignupCode(cfg: AuthConfig, transport: Transport, email: string): Promise<void> {
  const reply = await send(transport, "POST", `${trimmedUrl(cfg)}/auth/v1/resend`, baseHeaders(cfg), { type: "signup", email });
  if (!ok(reply)) throw reasonOf(reply, "send");
}
