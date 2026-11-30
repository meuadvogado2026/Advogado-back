import { describe, expect, it, vi } from "vitest";
import { executeAccountDeletion, deletionMediaFromUrl, publicDeletionJob, type DeletionManifest } from "../src/modules/privacy/accountDeletion.js";
import { MemoryAccountDeletionStore } from "../src/modules/privacy/memoryAccountDeletion.js";

const subject = "10000000-0000-4000-8000-000000000001";
const other = "10000000-0000-4000-8000-000000000002";
const manifest: DeletionManifest = { profileId: subject, lawyerIds: ["20000000-0000-4000-8000-000000000001"], storageOrigin: "https://project.supabase.co", media: [{ bucket: "lawyer-media", path: "lawyers/avatar/30000000-0000-4000-8000-000000000001.png" }] };

async function fixture(shared = false) {
  const domain = new Set([subject, other]);
  const related = new Set([subject, other]);
  const store = new MemoryAccountDeletionStore({
    capture: vi.fn(async () => structuredClone(manifest)),
    block: vi.fn(async () => {}),
    removeRelated: vi.fn(async value => { related.delete(value.profileId); }),
    removeDomain: vi.fn(async value => { domain.delete(value); }),
    domainExists: async value => domain.has(value), mediaShared: async () => shared
  });
  const { job } = await store.request({ profileId: subject, name: "Titular de teste", email: "subject@example.test", role: "lawyer" });
  return { store, job, domain, related };
}

describe("recoverable account deletion", () => {
  it("completes only after erasure, keeps the independent receipt and scrubs subject identifiers", async () => {
    const { store, job, domain, related } = await fixture();
    const result = await executeAccountDeletion(store, job.id, other);
    expect(result).toMatchObject({ status: "completed", profileId: null, name: "Conta excluída", email: "" });
    expect(result.verifiedAt).toBeTruthy();
    expect(result).not.toHaveProperty("manifest"); expect(result).not.toHaveProperty("leaseToken");
    expect((await store.get(job.id))?.manifest).toBeNull();
    expect([...domain]).toEqual([other]); expect([...related]).toEqual([other]);
  });

  it.each(["banAuth", "removeRelated", "removeMedia", "removeAuth", "removeDomain", "complete"] as const)("retries after %s has taken effect but its response fails", async stage => {
    const { store, job, domain } = await fixture();
    const original = store[stage].bind(store) as (...args: never[]) => Promise<unknown>;
    const spy = vi.spyOn(store, stage);
    spy.mockImplementationOnce((async (...args: never[]) => { await original(...args); throw new Error("provider message with private data must never escape"); }) as never);
    await expect(executeAccountDeletion(store, job.id, other)).rejects.toMatchObject({ code: "RETRY_REQUIRED", message: "RETRY_REQUIRED" });
    const failed = await store.get(job.id);
    expect(failed).toBeTruthy();
    if (stage !== "complete") {
      expect(failed?.status).toBe("in_review"); expect(failed?.manifest?.profileId).toBe(subject);
    }
    const result = await executeAccountDeletion(store, job.id, other);
    expect(result.status).toBe("completed"); expect(result.verifiedAt).toBeTruthy(); expect(domain.has(other)).toBe(true);
  });

  it("does not recapture inventory after the domain has gone", async () => {
    const { store, job } = await fixture();
    const capture = vi.spyOn(store, "capture");
    const complete = store.complete.bind(store);
    vi.spyOn(store, "complete").mockRejectedValueOnce(new Error("unavailable")).mockImplementation(complete);
    await expect(executeAccountDeletion(store, job.id, other)).rejects.toMatchObject({ code: "RETRY_REQUIRED" });
    expect((await store.get(job.id))?.profileId).toBeNull();
    await executeAccountDeletion(store, job.id, other);
    expect(capture).toHaveBeenCalledTimes(1);
  });

  it("serializes duplicate execution and makes completed retries side-effect free", async () => {
    const { store, job } = await fixture();
    let release!: () => void; let entered!: () => void;
    const started = new Promise<void>(resolve => { entered = resolve; });
    const wait = new Promise<void>(resolve => { release = resolve; });
    const remove = store.removeMedia.bind(store);
    const spy = vi.spyOn(store, "removeMedia").mockImplementation(async value => { entered(); await wait; await remove(value); });
    const first = executeAccountDeletion(store, job.id, other); await started;
    await expect(executeAccountDeletion(store, job.id, other)).rejects.toMatchObject({ code: "BUSY" });
    release(); await first; await executeAccountDeletion(store, job.id, other);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("rejects shared media and self execution before destructive effects", async () => {
    const { store, job, domain } = await fixture(true);
    const remove = vi.spyOn(store, "removeAuth");
    await expect(executeAccountDeletion(store, job.id, subject)).rejects.toMatchObject({ code: "SELF_DELETION" });
    await expect(executeAccountDeletion(store, job.id, other)).rejects.toMatchObject({ code: "MEDIA_REVIEW" });
    expect(remove).not.toHaveBeenCalled(); expect(domain.has(subject)).toBe(true);
    expect(publicDeletionJob((await store.get(job.id))!).needsMediaReview).toBe(true);
  });

  it("never completes while a postcondition still fails", async () => {
    const { store, job } = await fixture();
    vi.spyOn(store, "removeDomain").mockResolvedValue(undefined);
    await expect(executeAccountDeletion(store, job.id, other)).rejects.toMatchObject({ code: "RETRY_REQUIRED" });
    expect(publicDeletionJob((await store.get(job.id))!).status).toBe("in_review");
  });

  it("rejects an old lease after takeover and does not release the new owner", async () => {
    const { store, job } = await fixture();
    vi.useFakeTimers();
    try {
      await store.claim(job.id, "worker-a", other);
      vi.advanceTimersByTime(300001);
      await store.claim(job.id, "worker-b", other);
      await expect(store.heartbeat(job.id, "worker-a")).rejects.toMatchObject({ code: "LEASE_LOST" });
      await store.release(job.id, "worker-a", "RETRY_REQUIRED");
      expect((await store.get(job.id))?.leaseToken).toBe("worker-b");
    } finally { vi.useRealTimers(); }
  });

  it("maps unverified historical completed rows to pending review", async () => {
    const { job } = await fixture();
    expect(publicDeletionJob({ ...job, status: "completed", verifiedAt: null })).toMatchObject({ status: "in_review", completedAt: null, verifiedAt: null });
  });
});

describe("deletion media boundaries", () => {
  const origin = manifest.storageOrigin;
  it("accepts exact local uploaded objects and ignores external providers without fetching them", () => {
    expect(deletionMediaFromUrl(`${origin}/storage/v1/object/public/lawyer-media/${manifest.media[0]!.path}`, origin)).toEqual(manifest.media[0]);
    expect(deletionMediaFromUrl("https://external.example.test/photo.png", origin)).toBeNull();
  });
  it.each([
    "/storage/v1/object/public/partner-media/logo.png",
    "/storage/v1/object/public/lawyer-media/lawyers/avatar/%2e%2e/private.png",
    "/storage/v1/object/public/lawyer-media/lawyers/avatar/unknown.png",
    "/storage/v1/object/sign/lawyer-media/lawyers/avatar/30000000-0000-4000-8000-000000000001.png?token=private"
  ])("blocks ambiguous own-project asset %s", path => {
    expect(() => deletionMediaFromUrl(origin + path, origin)).toThrow("MEDIA_REVIEW");
  });
});
