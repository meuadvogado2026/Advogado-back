import type { AppEnv } from "../config/env.js";
import { createSupabaseAdminClient } from "../lib/supabase.js";
import { createMemoryRepositories } from "./memoryRepositories.js";
import { createSupabaseRepositories } from "./supabaseRepositories.js";
import { SupabaseAccountDeletionStore } from "../modules/privacy/supabaseAccountDeletion.js";
import type { Repositories } from "./types.js";

export function createRepositories(env: AppEnv): Repositories {
  if (env.NODE_ENV === "test") {
    return createMemoryRepositories();
  }

  const supabase = createSupabaseAdminClient(env);
  if (!supabase) {
    if (env.NODE_ENV === "production") {
      throw new Error("Supabase service role obrigatoria em producao.");
    }
    return createMemoryRepositories();
  }

  const repositories = createSupabaseRepositories(supabase);
  repositories.accountDeletion = new SupabaseAccountDeletionStore(createSupabaseAdminClient(env, 20_000)!);
  return repositories;
}
