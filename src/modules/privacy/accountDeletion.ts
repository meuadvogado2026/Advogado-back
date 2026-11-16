import { randomUUID } from "node:crypto";

export type DeletionMedia = { bucket: "lawyer-media"; path: string };
export type DeletionManifest = { profileId: string; lawyerIds: string[]; storageOrigin: string; media: DeletionMedia[] };
export type DeletionJob = {
  id: string; profileId: string | null; name: string; email: string; role: "client" | "lawyer" | "admin";
  status: "requested" | "in_review" | "completed"; requestedAt: string; dueAt: string;
  completedAt: string | null; verifiedAt: string | null; errorCode: string | null;
  manifest: DeletionManifest | null; leaseToken: string | null;
};
export type DeletionRequestInput = { profileId: string; name: string; email: string; role: DeletionJob["role"] };
export interface AccountDeletionStore {
  request(input: DeletionRequestInput): Promise<{ job: DeletionJob; created: boolean }>;
  list(): Promise<DeletionJob[]>;
  get(id: string): Promise<DeletionJob | null>;
  review(id: string): Promise<DeletionJob | null>;
  claim(id: string, worker: string, operator?: string): Promise<DeletionJob | null>;
  capture(job: DeletionJob): Promise<DeletionManifest>;
  freeze(id: string, worker: string, manifest: DeletionManifest): Promise<DeletionManifest>;
  heartbeat(id: string, worker: string): Promise<void>;
  banAuth(manifest: DeletionManifest): Promise<void>;
  removeRelated(manifest: DeletionManifest): Promise<void>;
  removeMedia(manifest: DeletionManifest): Promise<void>;
  removeAuth(manifest: DeletionManifest): Promise<void>;
  removeDomain(manifest: DeletionManifest): Promise<void>;
  complete(id: string, worker: string, operator?: string): Promise<DeletionJob>;
  release(id: string, worker: string, code: string): Promise<void>;
}

export class AccountDeletionError extends Error {
  constructor(public readonly code: "NOT_FOUND" | "BUSY" | "SELF_DELETION" | "MEDIA_REVIEW" | "RETRY_REQUIRED" | "LEASE_LOST") {
    super(code);
  }
}

export function publicDeletionJob(job: DeletionJob) {
  const verified = job.status === "completed" && Boolean(job.verifiedAt);
  const now = Date.now();
  const priority = now >= Date.parse(job.dueAt) ? "overdue" : now >= Date.parse(job.requestedAt) + 10 * 86400000 ? "warning" : "normal";
  return {
    id: job.id, profileId: job.profileId, name: verified ? "Conta excluída" : job.name,
    email: verified ? "" : job.email, role: job.role,
    status: job.status === "completed" && !verified ? "in_review" as const : job.status,
    requestedAt: job.requestedAt, dueAt: job.dueAt, completedAt: verified ? job.completedAt : null,
    verifiedAt: verified ? job.verifiedAt : null, priority, needsRetry: Boolean(job.errorCode),
    needsMediaReview: job.errorCode === "MEDIA_REVIEW"
  };
}

/** Accept only assets on our configured project, with the exact uploader path format. */
export function deletionMediaFromUrl(value: string, storageOrigin: string): DeletionMedia | null {
  let url: URL;
  try { url = new URL(value); } catch { throw new AccountDeletionError("MEDIA_REVIEW"); }
  const origin = new URL(storageOrigin);
  if (url.hostname !== origin.hostname) return null; // external provider; never fetch/delete it
  if (url.origin !== origin.origin || url.username || url.password || url.pathname.includes("%")) throw new AccountDeletionError("MEDIA_REVIEW");
  const match = url.pathname.match(/^\/storage\/v1\/(?:object|render\/image)\/public\/lawyer-media\/(lawyers\/(?:avatar|cover)\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:jpg|jpeg|png|webp))$/i);
  if (!match?.[1]) throw new AccountDeletionError("MEDIA_REVIEW");
  return { bucket: "lawyer-media", path: match[1] };
}

/** All effects are repeatable. The durable manifest survives deletion of profiles/Auth. */
export async function executeAccountDeletion(store: AccountDeletionStore, requestId: string, operator?: string) {
  const previous = await store.get(requestId);
  if (!previous) throw new AccountDeletionError("NOT_FOUND");
  if (previous.status === "completed" && previous.verifiedAt) return publicDeletionJob(previous);
  if ((previous.manifest?.profileId ?? previous.profileId) === operator) throw new AccountDeletionError("SELF_DELETION");
  const worker = randomUUID();
  const job = await store.claim(requestId, worker, operator);
  if (!job) throw new AccountDeletionError("BUSY");
  if (job.status === "completed" && job.verifiedAt) return publicDeletionJob(job);
  try {
    const manifest = job.manifest ?? await store.freeze(requestId, worker, await store.capture(job));
    for (const effect of [store.banAuth, store.removeRelated, store.removeMedia, store.removeAuth, store.removeDomain]) {
      await store.heartbeat(requestId, worker);
      await effect.call(store, manifest);
    }
    await store.heartbeat(requestId, worker);
    const completed = await store.complete(requestId, worker, operator);
    if (completed.status !== "completed" || !completed.verifiedAt || completed.profileId !== null || completed.manifest !== null || completed.email !== "") {
      throw new AccountDeletionError("RETRY_REQUIRED");
    }
    return publicDeletionJob(completed);
  } catch (error) {
    const safe = error instanceof AccountDeletionError ? error : new AccountDeletionError("RETRY_REQUIRED");
    try { await store.release(requestId, worker, safe.code); } catch { /* Expiring lease permits retry; never invent success. */ }
    throw safe;
  }
}
