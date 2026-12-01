import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import { createMemoryRepositories } from "../src/repositories/memoryRepositories.js";
const ADMIN = { authorization: "Bearer test-admin-token" };
const CLIENT = { authorization: "Bearer test-client-token" };
afterEach(() => vi.unstubAllEnvs());

describe("account deletion completion is not a manual status", () => {
  it("rejects completed without verified execution", async () => {
    const app = await buildApp(createMemoryRepositories());
    try {
      const requested = await app.inject({ method: "POST", url: "/v1/account-deletion-requests", headers: { authorization: "Bearer test-client-token" } });
      expect(requested.statusCode).toBe(201);
      const result = await app.inject({ method: "PATCH", url: `/v1/admin/account-deletion-requests/${requested.json().request.id}`, headers: { authorization: "Bearer test-admin-token" }, payload: { status: "completed" } });
      expect(result.statusCode).toBe(409);
      const listed = await app.inject({ method: "GET", url: "/v1/admin/account-deletion-requests", headers: { authorization: "Bearer test-admin-token" } });
      expect(listed.json().requests[0].status).not.toBe("completed");
    } finally { await app.close(); }
  });
});

describe("account deletion execution boundary", () => {
  async function fixture() {
    const repositories = createMemoryRepositories();
    await repositories.profiles.createClientProfile({ id: "test-client-user", name: "Fixture", email: "client@example.test" });
    const app = await buildApp(repositories);
    const response = await app.inject({ method: "POST", url: "/v1/account-deletion-requests", headers: CLIENT });
    return { repositories, app, id: response.json().request.id as string };
  }
  it("is idempotent at request creation", async () => {
    const { app, id } = await fixture();
    try {
      const second = await app.inject({ method: "POST", url: "/v1/account-deletion-requests", headers: CLIENT });
      expect(second.statusCode).toBe(200); expect(second.json().request.id).toBe(id);
    } finally { await app.close(); }
  });
  it("accepts the current APK's explicit empty JSON request without relaxing malformed payload parsing", async () => {
    const { app, id } = await fixture();
    try {
      const old = await app.inject({ method: "POST", url: "/v1/account-deletion-requests", headers: { ...CLIENT, "content-type": "application/json", "content-length": "0" } });
      expect(old.statusCode).toBe(200); expect(old.json().request.id).toBe(id);
      const malformed = await app.inject({ method: "POST", url: "/v1/account-deletion-requests", headers: { ...CLIENT, "content-type": "application/json" }, payload: "{" });
      expect(malformed.statusCode).toBe(400);
    } finally { await app.close(); }
  });
  it.each([{}, CLIENT, { authorization: "Bearer test-lawyer-token" }])("requires an admin to execute", async headers => {
    const { app, id } = await fixture();
    try {
      const response = await app.inject({ method: "POST", url: `/v1/admin/account-deletion-requests/${id}/execute`, headers, payload: { confirmation: "DELETE_ACCOUNT_AND_DATA" } });
      expect([401, 403]).toContain(response.statusCode);
    } finally { await app.close(); }
  });
  it("requires explicit confirmation and keeps execution disabled by default", async () => {
    vi.stubEnv("ACCOUNT_DELETION_ENABLED", "false");
    const { app, id } = await fixture();
    try {
      expect((await app.inject({ method: "POST", url: `/v1/admin/account-deletion-requests/${id}/execute`, headers: ADMIN, payload: {} })).statusCode).toBe(422);
      const disabled = await app.inject({ method: "POST", url: `/v1/admin/account-deletion-requests/${id}/execute`, headers: ADMIN, payload: { confirmation: "DELETE_ACCOUNT_AND_DATA" } });
      expect(disabled.statusCode).toBe(409);
      expect(disabled.json()).toMatchObject({
        error: { code: "CONFLICT", message: "A execução de exclusões está desativada. O pedido não foi alterado." }
      });
      const list = await app.inject({ method: "GET", url: "/v1/admin/account-deletion-requests", headers: ADMIN });
      expect(list.json().requests[0].status).toBe("requested");
    } finally { await app.close(); }
  });
  it("shows a retry after provider failure and refuses access once the domain has been erased", async () => {
    vi.stubEnv("ACCOUNT_DELETION_ENABLED", "true");
    const { app, id, repositories } = await fixture();
    vi.spyOn(repositories.accountDeletion!, "removeAuth").mockRejectedValueOnce(new Error("private provider details"));
    const execute = () => app.inject({ method: "POST", url: `/v1/admin/account-deletion-requests/${id}/execute`, headers: ADMIN, payload: { confirmation: "DELETE_ACCOUNT_AND_DATA" } });
    try {
      const failure = await execute(); expect(failure.statusCode).toBe(503); expect(failure.body).not.toContain("private provider");
      const pending = await app.inject({ method: "GET", url: "/v1/admin/account-deletion-requests", headers: ADMIN });
      expect(pending.json().requests[0]).toMatchObject({ status: "in_review", needsRetry: true });
      expect(pending.body).not.toContain("leaseToken"); expect(pending.body).not.toContain("manifest");
      const completed = await execute(); expect(completed.statusCode).toBe(200);
      expect(completed.json().request).toMatchObject({ status: "completed", email: "", profileId: null });
      expect(completed.json().request.verifiedAt).toBeTruthy();
      expect((await app.inject({ method: "GET", url: "/v1/me", headers: CLIENT })).statusCode).toBe(403);
      expect((await execute()).statusCode).toBe(200);
    } finally {
      await app.close();
      await repositories.profiles.createClientProfile({ id: "test-client-user", name: "Cliente Teste", email: "client@example.test" });
    }
  });
  it("does not allow the current administrator to execute their own request", async () => {
    vi.stubEnv("ACCOUNT_DELETION_ENABLED", "true");
    const app = await buildApp(createMemoryRepositories());
    try {
      const response = await app.inject({ method: "POST", url: "/v1/account-deletion-requests", headers: ADMIN });
      const executed = await app.inject({ method: "POST", url: `/v1/admin/account-deletion-requests/${response.json().request.id}/execute`, headers: ADMIN, payload: { confirmation: "DELETE_ACCOUNT_AND_DATA" } });
      expect(executed.statusCode).toBe(409);
    } finally { await app.close(); }
  });
});
