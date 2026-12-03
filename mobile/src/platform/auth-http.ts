// The phone's HTTP for the account services: the system's fetch with a time limit. Only the account server is
// reached from here (never a third party), and the body goes out as JSON.
import type { HttpReply, Transport } from "../services/auth/http.ts";

const TIMEOUT_MS = 20_000;

export const httpTransport: Transport = async (method, url, headers, body): Promise<HttpReply> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    const text = await response.text();
    let parsed: unknown = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }
    return { status: response.status, body: parsed };
  } finally {
    clearTimeout(timer);
  }
};
