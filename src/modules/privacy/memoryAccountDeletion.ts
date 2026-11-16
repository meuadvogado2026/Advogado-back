import { randomUUID } from "node:crypto";
import { AccountDeletionError, type AccountDeletionStore, type DeletionJob, type DeletionManifest, type DeletionRequestInput } from "./accountDeletion.js";

export type MemoryDeletionHooks = {
  capture(profileId: string): Promise<DeletionManifest>;
  block(profileId: string): Promise<void>;
  removeRelated(manifest: DeletionManifest): Promise<void>;
  removeDomain(profileId: string): Promise<void>;
  domainExists(profileId: string): Promise<boolean>;
  mediaShared?(manifest: DeletionManifest): Promise<boolean>;
};
/** Simulation only; real execution uses database leases and independently checked SQL. */
export class MemoryAccountDeletionStore implements AccountDeletionStore {
  private jobs = new Map<string, DeletionJob>();
  private expires = new Map<string, number>();
  private auth = new Set<string>();
  private media = new Set<string>();
  constructor(private readonly hooks: MemoryDeletionHooks) {}
  async request(input: DeletionRequestInput) {
    const existing = [...this.jobs.values()].find(job => job.profileId === input.profileId);
    if (existing) return { job: structuredClone(existing), created: false };
    const job: DeletionJob = { id: randomUUID(), profileId: input.profileId, name: input.name, email: input.email, role: input.role,
      status: "requested", requestedAt: new Date().toISOString(), dueAt: new Date(Date.now() + 15 * 86400000).toISOString(),
      completedAt: null, verifiedAt: null, errorCode: null, manifest: null, leaseToken: null };
    this.jobs.set(job.id, job); this.auth.add(input.profileId);
    return { job: structuredClone(job), created: true };
  }
  async list() { return structuredClone([...this.jobs.values()]); }
  async get(id: string) { return structuredClone(this.jobs.get(id) ?? null); }
  async review(id: string) {
    const job = this.jobs.get(id);
    if (!job || job.verifiedAt || job.leaseToken) return null;
    job.status = "in_review"; return structuredClone(job);
  }
  async claim(id: string, worker: string, operator?: string) {
    const job = this.jobs.get(id);
    if (!job) return null;
    if (job.status === "completed" && job.verifiedAt) return structuredClone(job);
    if ((job.manifest?.profileId ?? job.profileId) === operator) throw new AccountDeletionError("SELF_DELETION");
    if (job.leaseToken && (this.expires.get(id) ?? 0) > Date.now()) return null;
    job.leaseToken = worker; this.expires.set(id, Date.now() + 300000); job.status = "in_review"; job.errorCode = null;
    const target = job.manifest?.profileId ?? job.profileId;
    if (!target) throw new AccountDeletionError("RETRY_REQUIRED");
    await this.hooks.block(target);
    return structuredClone(job);
  }
  async heartbeat(id: string, worker: string) {
    if (this.jobs.get(id)?.leaseToken !== worker || (this.expires.get(id) ?? 0) <= Date.now()) throw new AccountDeletionError("LEASE_LOST");
    this.expires.set(id, Date.now() + 300000);
  }
  async capture(job: DeletionJob) {
    if (!job.profileId) throw new AccountDeletionError("RETRY_REQUIRED");
    return this.hooks.capture(job.profileId);
  }
  async freeze(id: string, worker: string, manifest: DeletionManifest) {
    await this.heartbeat(id, worker);
    const job = this.jobs.get(id)!;
    if (job.manifest) return structuredClone(job.manifest);
    if (await this.hooks.mediaShared?.(manifest)) throw new AccountDeletionError("MEDIA_REVIEW");
    job.manifest = structuredClone(manifest);
    for (const object of manifest.media) this.media.add(object.bucket + "/" + object.path);
    return structuredClone(manifest);
  }
  async banAuth(_manifest: DeletionManifest) { /* simulated provider */ }
  async removeRelated(manifest: DeletionManifest) { await this.hooks.removeRelated(manifest); }
  async removeMedia(manifest: DeletionManifest) { for (const object of manifest.media) this.media.delete(object.bucket + "/" + object.path); }
  async removeAuth(manifest: DeletionManifest) { this.auth.delete(manifest.profileId); }
  async removeDomain(manifest: DeletionManifest) {
    await this.hooks.removeDomain(manifest.profileId);
    for (const job of this.jobs.values()) if (job.profileId === manifest.profileId) job.profileId = null;
  }
  async complete(id: string, worker: string) {
    await this.heartbeat(id, worker);
    const job = this.jobs.get(id)!; const manifest = job.manifest;
    if (!manifest || await this.hooks.domainExists(manifest.profileId) || this.auth.has(manifest.profileId)
      || manifest.media.some(object => this.media.has(object.bucket + "/" + object.path))) throw new AccountDeletionError("RETRY_REQUIRED");
    Object.assign(job, { status: "completed", profileId: null, name: "Conta excluída", email: "", manifest: null,
      leaseToken: null, errorCode: null, completedAt: new Date().toISOString(), verifiedAt: new Date().toISOString() });
    return structuredClone(job);
  }
  async release(id: string, worker: string, code: string) {
    const job = this.jobs.get(id);
    if (job?.leaseToken === worker) { job.leaseToken = null; job.errorCode = code; }
  }
}
