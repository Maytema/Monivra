// The one HTTP shape the account services use. The phone supplies the real transport (platform/auth-http.ts);
// tests supply a fake one. A transport that cannot reach the server throws; `send` turns that into one error.
export interface HttpReply {
  status: number;
  body: unknown;
}

export type Transport = (method: "GET" | "POST" | "PUT", url: string, headers: Record<string, string>, body?: unknown) => Promise<HttpReply>;

export type AuthErrorReason =
  | "rate-limited"
  | "invalid-code"
  | "pro-required"
  | "not-configured"
  | "network"
  | "unexpected"
  | "wrong-password"
  | "unconfirmed"
  | "email-taken"
  | "weak-password"
  | "same-password";

export class AuthError extends Error {
  readonly reason: AuthErrorReason;
  constructor(reason: AuthErrorReason) {
    super(reason);
    this.reason = reason;
  }
}

export interface AuthConfig {
  // The project address, without a trailing slash, e.g. https://<project>.supabase.co
  url: string;
  // The public key of the project. It is not a secret: every row is protected by the database rules, not by this key.
  anonKey: string;
}

export async function send(transport: Transport, method: "GET" | "POST" | "PUT", url: string, headers: Record<string, string>, body?: unknown): Promise<HttpReply> {
  try {
    return await transport(method, url, headers, body);
  } catch (error) {
    if (error instanceof AuthError) throw error;
    throw new AuthError("network");
  }
}

export function baseHeaders(cfg: AuthConfig, token?: string): Record<string, string> {
  return {
    apikey: cfg.anonKey,
    "Content-Type": "application/json",
    Authorization: `Bearer ${token ?? cfg.anonKey}`,
  };
}

export const trimmedUrl = (cfg: AuthConfig): string => cfg.url.replace(/\/+$/, "");
