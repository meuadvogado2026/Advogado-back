import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { AppEnv } from "../config/env.js";

export function hasUsableServiceRoleKey(env: AppEnv) {
  return Boolean(env.SUPABASE_SERVICE_ROLE_KEY && env.SUPABASE_SERVICE_ROLE_KEY !== "replace-with-railway-secret");
}

export function createSupabaseAdminClient(env: AppEnv, requestTimeoutMs?: number): SupabaseClient | null {
  if (!hasUsableServiceRoleKey(env)) {
    return null;
  }

  return createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY!, {
    ...(requestTimeoutMs ? { global: { fetch: ((input, init) => {
      const signals = [AbortSignal.timeout(requestTimeoutMs), init?.signal, input instanceof Request ? input.signal : undefined].filter((signal): signal is AbortSignal => Boolean(signal));
      return fetch(input, { ...init, signal: AbortSignal.any(signals) });
    }) as typeof fetch } } : {}),
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  });
}
