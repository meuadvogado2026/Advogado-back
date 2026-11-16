import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { AccountDeletionError, deletionMediaFromUrl, type AccountDeletionStore, type DeletionJob, type DeletionManifest, type DeletionRequestInput } from "./accountDeletion.js";

const manifestSchema = z.object({
  profileId: z.uuid(), lawyerIds: z.array(z.uuid()), storageOrigin: z.url(),
  media: z.array(z.object({ bucket: z.literal("lawyer-media"), path: z.string() }))
});
const columns = "id, profile_id, requester_name, requester_email, requester_role, status, requested_at, due_at, completed_at, verified_at, execution_error_code, execution_manifest, lease_token";
function checked(error: { message?: string } | null) {
  if (!error) return;
  if (error.message?.includes("ACCOUNT_MEDIA_REVIEW_REQUIRED")) throw new AccountDeletionError("MEDIA_REVIEW");
  if (error.message?.includes("LEASE_LOST")) throw new AccountDeletionError("LEASE_LOST");
  if (error.message?.includes("SELF_ACCOUNT_DELETION")) throw new AccountDeletionError("SELF_DELETION");
  throw new AccountDeletionError("RETRY_REQUIRED");
}
const jobSchema = z.object({
  id: z.uuid(), profile_id: z.uuid().nullable(), requester_name: z.string(), requester_email: z.string(),
  requester_role: z.enum(["client", "lawyer", "admin"]), status: z.enum(["requested", "in_review", "completed"]),
  requested_at: z.string(), due_at: z.string(), completed_at: z.string().nullable(), verified_at: z.string().nullable(),
  execution_error_code: z.string().nullable(), lease_token: z.uuid().nullable(), execution_manifest: z.unknown()
});
function mapJob(value: unknown): DeletionJob {
  const row = jobSchema.parse(value);
  const raw = row.execution_manifest;
  const manifest = raw && typeof raw === "object" && Object.keys(raw).length ? manifestSchema.parse(raw) : null;
  return {
    id: String(row.id), profileId: row.profile_id as string | null,
    name: String(row.requester_name), email: String(row.requester_email), role: row.requester_role as DeletionJob["role"],
    status: row.status as DeletionJob["status"], requestedAt: String(row.requested_at), dueAt: String(row.due_at),
    completedAt: row.completed_at as string | null, verifiedAt: row.verified_at as string | null,
    errorCode: row.execution_error_code as string | null, leaseToken: row.lease_token as string | null, manifest
  };
}

export class SupabaseAccountDeletionStore implements AccountDeletionStore {
  constructor(private readonly client: SupabaseClient) {}
  get storageOrigin() { return new URL(this.client.storage.from("lawyer-media").getPublicUrl("probe").data.publicUrl).origin; }

  private async rows(table: string, selected: string, filter?: { column: string; value: string }) {
    const result: Record<string, unknown>[] = [];
    let expected: number | null = null;
    for (;;) {
      let query = this.client.from(table).select(selected, { count: "exact" }).order("id", { ascending: true });
      if (filter) query = query.eq(filter.column, filter.value);
      const { data, error, count } = await query.range(result.length, result.length + 499);
      checked(error);
      if (count === null || (expected !== null && count !== expected)) throw new AccountDeletionError("RETRY_REQUIRED");
      expected = count;
      if (!data?.length && result.length < count) throw new AccountDeletionError("RETRY_REQUIRED");
      result.push(...z.array(z.record(z.string(), z.unknown())).parse(data ?? []));
      if (result.length >= count) return result;
    }
  }

  async get(id: string) {
    const { data, error } = await this.client.from("account_deletion_requests").select(columns).eq("id", id).maybeSingle();
    checked(error); return data ? mapJob(data) : null;
  }
  async list() { return (await this.rows("account_deletion_requests", columns)).map(mapJob); }
  async request(input: DeletionRequestInput) {
    const find = () => this.client.from("account_deletion_requests").select(columns).eq("profile_id", input.profileId).maybeSingle();
    const existing = await find(); checked(existing.error);
    if (existing.data) return { job: mapJob(existing.data), created: false };
    const inserted = await this.client.from("account_deletion_requests").insert({
      profile_id: input.profileId, requester_name: input.name, requester_email: input.email,
      requester_role: input.role, due_at: new Date(Date.now() + 15 * 86400000).toISOString()
    }).select(columns).single();
    if (inserted.error?.code === "23505") {
      const concurrent = await find(); checked(concurrent.error);
      if (concurrent.data) return { job: mapJob(concurrent.data), created: false };
    }
    checked(inserted.error);
    if (!inserted.data) throw new AccountDeletionError("RETRY_REQUIRED");
    return { job: mapJob(inserted.data), created: true };
  }
  async review(id: string) {
    const { data, error } = await this.client.from("account_deletion_requests").update({ status: "in_review" })
      .eq("id", id).is("verified_at", null).is("lease_token", null).select(columns).maybeSingle();
    checked(error); return data ? mapJob(data) : null;
  }
  async claim(id: string, worker: string, operator?: string) {
    const { data, error } = await this.client.rpc("claim_account_deletion", { p_request_id: id, p_worker: worker, p_operator: operator ?? null }).maybeSingle();
    checked(error); return data ? mapJob(data) : null;
  }
  async heartbeat(id: string, worker: string) {
    const { error } = await this.client.rpc("heartbeat_account_deletion", { p_request_id: id, p_worker: worker }); checked(error);
  }
  async capture(job: DeletionJob): Promise<DeletionManifest> {
    if (!job.profileId) throw new AccountDeletionError("RETRY_REQUIRED");
    const { data: profile, error } = await this.client.from("profiles").select("id, avatar_url, cover_url").eq("id", job.profileId).maybeSingle();
    checked(error);
    if (!profile) throw new AccountDeletionError("RETRY_REQUIRED");
    const lawyers = await this.rows("lawyer_profiles", "id", { column: "profile_id", value: job.profileId });
    const assets = await this.rows("profile_media_assets", "id, url", { column: "profile_id", value: job.profileId });
    const urls = new Set([...assets.map(asset => String(asset.url)), profile.avatar_url, profile.cover_url].filter((url): url is string => typeof url === "string" && Boolean(url)));
    const media = new Map<string, NonNullable<ReturnType<typeof deletionMediaFromUrl>>>();
    for (const url of urls) {
      const object = deletionMediaFromUrl(url, this.storageOrigin);
      if (object) media.set(object.bucket + "/" + object.path, object);
    }
    const owned = await this.client.rpc("owned_account_deletion_media", { p_profile_id: job.profileId });
    checked(owned.error);
    const ownedObjects = z.array(z.object({ bucket: z.string(), path: z.string() })).parse(owned.data);
    for (const object of ownedObjects) {
      const parsed = deletionMediaFromUrl(`${this.storageOrigin}/storage/v1/object/public/${object.bucket}/${object.path}`, this.storageOrigin);
      if (!parsed) throw new AccountDeletionError("MEDIA_REVIEW");
      media.set(parsed.bucket + "/" + parsed.path, parsed);
    }
    return manifestSchema.parse({ profileId: job.profileId, lawyerIds: lawyers.map(lawyer => lawyer.id), storageOrigin: this.storageOrigin, media: [...media.values()] });
  }
  async freeze(id: string, worker: string, manifest: DeletionManifest) {
    const { data, error } = await this.client.rpc("freeze_account_deletion", { p_request_id: id, p_worker: worker, p_manifest: manifest });
    checked(error); return manifestSchema.parse(data);
  }

  private async authPresent(profileId: string) {
    const { data, error } = await this.client.auth.admin.getUserById(profileId);
    if (error?.code === "user_not_found" && error.status === 404) return false;
    checked(error);
    if (!data?.user?.id || data.user.id !== profileId) throw new AccountDeletionError("RETRY_REQUIRED");
    return true;
  }
  async banAuth(manifest: DeletionManifest) {
    if (!await this.authPresent(manifest.profileId)) return;
    const { error } = await this.client.auth.admin.updateUserById(manifest.profileId, { ban_duration: "876000h" });
    if (error?.code === "user_not_found" && error.status === 404) return;
    checked(error);
  }
  async removeAuth(manifest: DeletionManifest) {
    if (!await this.authPresent(manifest.profileId)) return;
    const { error } = await this.client.auth.admin.deleteUser(manifest.profileId);
    if (error?.code === "user_not_found" && error.status === 404) return;
    checked(error);
  }
  async removeRelated(manifest: DeletionManifest) {
    const profileId = manifest.profileId;
    checked((await this.client.from("match_events").delete().eq("client_profile_id", profileId)).error);
    if (manifest.lawyerIds.length) checked((await this.client.from("match_events").delete().in("lawyer_profile_id", manifest.lawyerIds)).error);
    checked((await this.client.from("prayer_requests").delete().eq("client_profile_id", profileId)).error);
    const eventFilter = [`actor_profile_id.eq.${profileId}`, `dedupe_key.ilike.*${profileId}*`];
    if (manifest.lawyerIds.length) {
      eventFilter.push(`lawyer_profile_id.in.(${manifest.lawyerIds.join(",")})`);
      eventFilter.push(...manifest.lawyerIds.map(id => `dedupe_key.ilike.*${id}*`));
    }
    checked((await this.client.from("lawyer_events").delete().or(eventFilter.join(","))).error);
    // Include derived identifiers even when an old FK has already been nulled.
    const identifiers = new Set([profileId, ...manifest.lawyerIds]);
    const audits = await this.rows("audit_logs", "id, actor_profile_id, entity_id, metadata");
    const affected = audits.filter(row => identifiers.has(String(row.actor_profile_id)) || identifiers.has(String(row.entity_id))
      || [...identifiers].some(id => JSON.stringify(row.metadata ?? {}).toLowerCase().includes(id.toLowerCase()))).map(row => String(row.id));
    for (let index = 0; index < affected.length; index += 100) checked((await this.client.from("audit_logs").delete().in("id", affected.slice(index, index + 100))).error);
  }
  async removeMedia(manifest: DeletionManifest) {
    if (!manifest.media.length) return;
    for (const object of manifest.media) {
      // Revalidate persisted paths; a stale/malformed manifest never expands scope.
      const canonical = `${manifest.storageOrigin}/storage/v1/object/public/${object.bucket}/${object.path}`;
      if (deletionMediaFromUrl(canonical, this.storageOrigin)?.path !== object.path) throw new AccountDeletionError("MEDIA_REVIEW");
      checked((await this.client.storage.from(object.bucket).remove([object.path])).error);
    }
  }
  async removeDomain(manifest: DeletionManifest) {
    checked((await this.client.from("profiles").delete().eq("id", manifest.profileId)).error);
  }
  async complete(id: string, worker: string, operator?: string) {
    const job = await this.get(id);
    if (!job?.manifest || await this.authPresent(job.manifest.profileId)) throw new AccountDeletionError("RETRY_REQUIRED");
    const { data, error } = await this.client.rpc("complete_account_deletion", { p_request_id: id, p_worker: worker, p_operator: operator ?? null }).single();
    checked(error);
    if (!data) throw new AccountDeletionError("RETRY_REQUIRED");
    return mapJob(data);
  }
  async release(id: string, worker: string, code: string) {
    const { error } = await this.client.from("account_deletion_requests").update({ lease_token: null, lease_expires_at: null, execution_error_code: code })
      .eq("id", id).eq("lease_token", worker).is("verified_at", null);
    checked(error);
  }
}
