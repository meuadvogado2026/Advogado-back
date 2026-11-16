import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { buildApp } from "../src/app.js";
import { createMemoryRepositories } from "../src/repositories/memoryRepositories.js";
import { createSupabaseRepositories } from "../src/repositories/supabaseRepositories.js";

const ADMIN = { authorization: "Bearer test-admin-token" };

describe("admin Users excludes lawyer accounts", () => {
  const repositories = createMemoryRepositories();
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeAll(async () => {
    await repositories.profiles.createClientProfile({ id: "visibility-client-a", name: "Visibility Cliente A", email: "visibility-a@example.test" });
    await repositories.profiles.createClientProfile({ id: "visibility-client-b", name: "Visibility Cliente B", email: "visibility-b@example.test" });
    await repositories.profiles.updateBlocked("visibility-client-b", true);
    // A lawyer role is excluded even without a linked lawyer_profiles record.
    await repositories.profiles.createLawyerProfile({ name: "Visibility Advogado", email: "visibility-lawyer@example.test", whatsapp: "11900000000" }, { profileId: "visibility-lawyer" });
    app = await buildApp(repositories);
  });
  afterAll(async () => { await app.close(); });

  it("excludes lawyers from the legacy response while preserving clients and admins", async () => {
    const response = await app.inject({ method: "GET", url: "/v1/admin/users", headers: ADMIN });
    expect(response.statusCode).toBe(200);
    const users = response.json().users as Array<{ id: string; role: string; blockedAt: string | null }>;
    expect(users.some(user => user.role === "lawyer")).toBe(false);
    expect(users.some(user => user.role === "admin")).toBe(true);
    expect(users.find(user => user.id === "visibility-client-b")?.blockedAt).toBeTruthy();
    expect(users.find(user => user.id === "visibility-client-a")?.blockedAt).toBeNull();
    expect((await repositories.profiles.getById("visibility-lawyer"))?.role).toBe("lawyer");
  });

  it("filters before totals and paging, including blocked clients", async () => {
    const pages = await Promise.all([1, 2, 3].map(page => app.inject({ method: "GET", url: `/v1/admin/users?page=${page}&pageSize=1&search=Visibility`, headers: ADMIN })));
    for (const page of pages) {
      expect(page.statusCode).toBe(200);
      expect(page.json().pagination).toMatchObject({ total: 2, totalPages: 2, pageSize: 1 });
    }
    expect(new Set(pages.slice(0, 2).flatMap(page => page.json().users.map((user: { id: string }) => user.id))))
      .toEqual(new Set(["visibility-client-a", "visibility-client-b"]));
    expect(pages[2]!.json().users).toEqual([]);
  });

  it.each(["visibility-lawyer@example.test", "lawyer"])("does not reintroduce lawyers when searching %s", async search => {
    const response = await app.inject({ method: "GET", url: `/v1/admin/users?page=1&pageSize=10&search=${encodeURIComponent(search)}`, headers: ADMIN });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ users: [], pagination: { total: 0, totalPages: 1 } });
  });

  it("does not let a query parameter disable the menu filter", async () => {
    const response = await app.inject({ method: "GET", url: "/v1/admin/users?page=1&pageSize=100&excludeLawyers=false", headers: ADMIN });
    expect(response.statusCode).toBe(200);
    expect(response.json().users.some((user: { role: string }) => user.role === "lawyer")).toBe(false);
  });

  it("preserves the dedicated lawyer list and internal blocking operations", async () => {
    const response = await app.inject({ method: "GET", url: "/v1/admin/lawyers", headers: ADMIN });
    expect(response.statusCode).toBe(200);
    expect(response.json().lawyers.some((lawyer: { id: string }) => lawyer.id === "fixture-lawyer-dashboard")).toBe(true);
    const blocked = await repositories.profiles.updateBlocked("visibility-lawyer", true);
    expect(blocked).toMatchObject({ id: "visibility-lawyer", role: "lawyer" });
    expect(blocked?.blockedAt).toBeTruthy();
    expect((await repositories.profiles.updateBlocked("visibility-lawyer", false))?.blockedAt).toBeNull();
  });

  it.each([
    { headers: {}, status: 401 },
    { headers: { authorization: "Bearer test-client-token" }, status: 403 },
    { headers: { authorization: "Bearer test-lawyer-token" }, status: 403 }
  ])("retains admin authorization: $status", async ({ headers, status }) => {
    const response = await app.inject({ method: "GET", url: "/v1/admin/users", headers });
    expect(response.statusCode).toBe(status);
  });
});

function databaseFixture() {
  const rows = [
    { id: "lawyer-a", role: "lawyer", name: "Visibility Lawyer A" },
    { id: "client-a", role: "client", name: "Visibility Client A" },
    { id: "lawyer-b", role: "lawyer", name: "Visibility Lawyer B" },
    { id: "client-b", role: "client", name: "Visibility Client B" },
    { id: "admin-a", role: "admin", name: "Administrator" }
  ].map(row => ({ ...row, email: `${row.id}@example.test`, phone: null, avatar_url: null, cover_url: null, blocked_at: null, created_at: "2026-11-15T12:00:00Z", updated_at: "2026-11-15T12:00:00Z" }));
  const fetchImpl: typeof fetch = async input => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.pathname.endsWith("/lawyer_profiles")) return new Response("[]", { headers: { "Content-Type": "application/json" } });
    if (!url.pathname.endsWith("/profiles")) throw new Error(`Unexpected fixture path: ${url.pathname}`);
    let filtered = rows;
    if (url.searchParams.get("role") === "neq.lawyer") filtered = filtered.filter(row => row.role !== "lawyer");
    const search = url.searchParams.get("or")?.match(/name\.ilike\.%([^%]+)%/)?.[1];
    if (search) filtered = filtered.filter(row => row.name.toLowerCase().includes(search.toLowerCase()));
    const total = filtered.length;
    const offset = Number(url.searchParams.get("offset") ?? 0);
    const limit = Number(url.searchParams.get("limit") ?? total);
    return new Response(JSON.stringify(filtered.slice(offset, offset + limit)), {
      headers: { "Content-Type": "application/json", "Content-Range": `${offset}-${offset + limit - 1}/${total}` }
    });
  };
  const client = createClient("https://database.example.test", "public-test-key", { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: fetchImpl } });
  return createSupabaseRepositories(client).profiles;
}

describe("Supabase user visibility and pagination over mixed roles", () => {
  it("excludes lawyers before database count/range, not after fetching a page", async () => {
    const profiles = databaseFixture();
    const page = await profiles.listAdminUsersPage({ page: 1, pageSize: 1, search: "Visibility", excludeLawyers: true });
    expect(page.total).toBe(2);
    expect(page.items.map(user => user.id)).toEqual(["client-a"]);
    const second = await profiles.listAdminUsersPage({ page: 2, pageSize: 1, search: "Visibility", excludeLawyers: true });
    expect(second.total).toBe(2);
    expect(second.items.map(user => user.id)).toEqual(["client-b"]);
  });

  it("filters the legacy query and preserves full internal enumeration by default", async () => {
    const profiles = databaseFixture();
    expect((await profiles.listAdminUsers({ excludeLawyers: true })).map(user => user.id)).toEqual(["client-a", "client-b", "admin-a"]);
    expect((await profiles.listAdminUsers()).some(user => user.role === "lawyer")).toBe(true);
  });
});
