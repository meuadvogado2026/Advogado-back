import { z } from "zod";
import { loadEnv } from "../src/config/env.js";
import { createSupabaseAdminClient } from "../src/lib/supabase.js";
import { AccountDeletionError, executeAccountDeletion } from "../src/modules/privacy/accountDeletion.js";
import { SupabaseAccountDeletionStore } from "../src/modules/privacy/supabaseAccountDeletion.js";

async function main() {
  if (process.argv.includes("--help")) { console.log("npm run account-deletion -- --request-id=<uuid> [--apply]. Dry-run por padrão; nunca aceita --profile-id."); return; }
  const requestId = process.argv.find(value => value.startsWith("--request-id="))?.slice("--request-id=".length);
  if (!z.uuid().safeParse(requestId).success || process.argv.some(value => value.startsWith("--profile-id="))) throw new AccountDeletionError("RETRY_REQUIRED");
  const apply = process.argv.includes("--apply");
  const env = loadEnv();
  if (apply && (process.env.ACCOUNT_DELETION_CONFIRMATION !== "APPLY_ACCOUNT_DELETION" || env.ACCOUNT_DELETION_ENABLED !== "true")) throw new AccountDeletionError("RETRY_REQUIRED");
  const client = createSupabaseAdminClient(env, 20_000);
  if (!client) throw new AccountDeletionError("RETRY_REQUIRED");
  const store = new SupabaseAccountDeletionStore(client);
  if (!apply) {
    const job = await store.get(requestId!);
    if (!job) throw new AccountDeletionError("NOT_FOUND");
    const manifest = job.manifest ?? (job.verifiedAt ? null : await store.capture(job));
    console.log(JSON.stringify({ mode: "dry-run", requestId, status: job.status, verified: Boolean(job.verifiedAt), mediaObjects: manifest?.media.length ?? 0, lawyerProfiles: manifest?.lawyerIds.length ?? 0, applied: false }));
    return;
  }
  const result = await executeAccountDeletion(store, requestId!);
  console.log(JSON.stringify({ requestId, status: result.status, verifiedAt: result.verifiedAt, applied: true }));
}
main().catch(error => {
  console.error(JSON.stringify({ status: "not_completed", code: error instanceof AccountDeletionError ? error.code : "RETRY_REQUIRED" }));
  process.exitCode = 1;
});
