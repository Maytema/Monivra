// The cloud copy of the data file. Writes go through one database function (save_backup), which checks the plan
// itself: automatic copies need Pro, and the server decides that, not the phone. Reads return only the person's own row.
import { AuthError, baseHeaders, send, trimmedUrl, type AuthConfig, type HttpReply, type Transport } from "./http.ts";

export interface CloudCopy {
  // The data file as text (the same file the person can save by hand).
  payload: string;
  updatedAt: string;
}

export type Plan = "free" | "pro";

// The database says "automatic copies need Pro" in its message when the plan is not enough (see the migration).
export function saveReasonOf(reply: HttpReply): AuthError {
  if (reply.status === 429) return new AuthError("rate-limited");
  const message = (reply.body as { message?: unknown } | null)?.message;
  if (typeof message === "string" && message.includes("need Pro")) return new AuthError("pro-required");
  return new AuthError("unexpected");
}

export async function saveCopy(cfg: AuthConfig, transport: Transport, token: string, payload: string, automatic: boolean): Promise<void> {
  const reply = await send(transport, "POST", `${trimmedUrl(cfg)}/rest/v1/rpc/save_backup`, baseHeaders(cfg, token), { p_payload: payload, p_auto: automatic });
  if (reply.status < 200 || reply.status > 299) throw saveReasonOf(reply);
}

export async function loadCopy(cfg: AuthConfig, transport: Transport, token: string): Promise<CloudCopy | null> {
  const reply = await send(transport, "GET", `${trimmedUrl(cfg)}/rest/v1/cloud_backups?select=payload,updated_at`, baseHeaders(cfg, token));
  if (reply.status < 200 || reply.status > 299) throw new AuthError("unexpected");
  const rows = reply.body as { payload?: unknown; updated_at?: unknown }[];
  const row = Array.isArray(rows) ? rows[0] : undefined;
  if (!row) return null;
  if (typeof row.payload !== "string" || typeof row.updated_at !== "string") throw new AuthError("unexpected");
  return { payload: row.payload, updatedAt: row.updated_at };
}

export async function loadPlan(cfg: AuthConfig, transport: Transport, token: string): Promise<Plan> {
  const reply = await send(transport, "GET", `${trimmedUrl(cfg)}/rest/v1/profiles?select=plan`, baseHeaders(cfg, token));
  if (reply.status < 200 || reply.status > 299) throw new AuthError("unexpected");
  const rows = reply.body as { plan?: unknown }[];
  return Array.isArray(rows) && rows[0]?.plan === "pro" ? "pro" : "free";
}
