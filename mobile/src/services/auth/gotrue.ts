// Sign-in with a one-time code sent to e-mail (Supabase Auth). No password is ever asked for or stored.
// The codes themselves are checked by the server: short life, a limit on how often they are sent and tried.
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

// Turns a refused request into the reason the screen can say in plain words.
export function reasonOf(reply: HttpReply, context: "send" | "verify"): AuthError {
  if (reply.status === 429) return new AuthError("rate-limited");
  if (context === "verify" && (reply.status === 400 || reply.status === 403 || reply.status === 401)) return new AuthError("invalid-code");
  return new AuthError("unexpected");
}

export async function requestCode(cfg: AuthConfig, transport: Transport, email: string): Promise<void> {
  const reply = await send(transport, "POST", `${trimmedUrl(cfg)}/auth/v1/otp`, baseHeaders(cfg), { email, create_user: true });
  if (reply.status < 200 || reply.status > 299) throw reasonOf(reply, "send");
}

export async function verifyCode(cfg: AuthConfig, transport: Transport, email: string, code: string, now: number): Promise<Session> {
  const reply = await send(transport, "POST", `${trimmedUrl(cfg)}/auth/v1/verify`, baseHeaders(cfg), { type: "email", email, token: code });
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
