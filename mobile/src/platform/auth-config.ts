// The account server's address and public key, given when the app is built (EXPO_PUBLIC_* variables).
// Without them the sign-in says that it is not set up, and the app works as before, without an account.
import type { AuthConfig } from "../services/auth/http.ts";

const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? "";
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? "";

export const authConfig: AuthConfig | null = url && anonKey ? { url, anonKey } : null;
