import { strict as assert } from "node:assert";
import { once } from "node:events";
import { test } from "node:test";
import express from "express";
import { internalProvisionRouter, prismaInternalStore, ProvisionConflict, resolveUniqueSchoolSlug } from "./internal-provision.js";
import { verifyPassword } from "./password.js";
import { tenantAccessible } from "./tenant-access.js";

const future = "2099-12-31T23:59:59Z";
const valid = { institutionName: "Sekolah Uji", npsn: "P1234567", subdomain: "sekolahuji", adminName: "Admin Sekolah", adminEmail: "ADMIN@example.invalid", adminPhone: "08123456789", plan: "Tahunan", expiresAt: future };

test("internal provisioning authenticates, validates, and returns a usable temporary password", async () => {
  const previousAppOrigin = process.env.APP_ORIGIN;
  process.env.APP_ORIGIN = "https://rsch.my.id";
  let secret: string | undefined = "test-secret";
  let hash = "";
  let calls = 0;
  const app = express();
  app.use("/api/internal", internalProvisionRouter({
    async provision(data, passwordHash) { calls++; hash = passwordHash; assert.equal(data.adminEmail, "admin@example.invalid"); return "tenant-id"; },
    async updateStatus(npsn, status, expiresAt) { calls++; assert.equal(npsn, "P1234567"); assert.equal(status, "SUSPENDED"); assert.equal(expiresAt?.toISOString(), "2099-12-31T23:59:59.000Z"); return true; },
    async getTheme() { return null; },
    async updateTheme() { return 0; },
  }, { secret: () => secret }));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}/api/internal`;
  const send = (path: string, method: string, body: unknown, auth = "Bearer test-secret", extra: Record<string, string> = {}) => fetch(base + path, { method, headers: { authorization: auth, "content-type": "application/json", ...extra }, body: JSON.stringify(body) });
  try {
    assert.equal((await send("/provision", "POST", valid, "")).status, 401);
    assert.equal((await send("/provision", "POST", valid, "Bearer wrong")).status, 401);
    secret = "";
    assert.equal((await send("/provision", "POST", valid, "Bearer test-secret")).status, 401);
    secret = "test-secret";
    assert.equal((await send("/provision", "POST", valid, "Bearer test-secret", { origin: "http://localhost:3000" })).status, 403);
    assert.equal((await fetch(`${base}/health`)).status, 401);
    const health = await fetch(`${base}/health`, { headers: { authorization: "Bearer test-secret" } });
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { success: true });
    for (const body of [{ ...valid, npsn: "bad" }, { ...valid, subdomain: "a.example.com" }, { ...valid, subdomain: "sekolah-uji" }, { ...valid, subdomain: "sekolah uji" }, { ...valid, subdomain: "www" }, { ...valid, expiresAt: "2026-02-30T00:00:00Z" }, { ...valid, expiresAt: "2000-01-01T00:00:00Z" }]) {
      assert.equal((await send("/provision", "POST", body)).status, 400);
    }
    assert.equal(calls, 0);
    const created = await send("/provision", "POST", valid);
    assert.equal(created.status, 201);
    assert.equal(created.headers.get("cache-control"), "no-store");
    const result = await created.json();
    assert.deepEqual(Object.keys(result).sort(), ["initialUsername", "loginUrl", "success", "temporaryPassword", "tenantId"].sort());
    assert.equal(result.tenantId, "tenant-id");
    assert.equal(result.loginUrl, "https://sekolahuji.rsch.my.id/login");
    assert.equal(result.initialUsername, "admin@example.invalid");
    assert.match(result.temporaryPassword, /^[A-Za-z0-9_-]{24}$/);
    assert.notEqual(hash, result.temporaryPassword);
    assert.ok(await verifyPassword(result.temporaryPassword, hash));
    assert.equal((await send("/tenants/P1234567/status", "PATCH", { status: "ACTIVE", expiresAt: "2000-01-01T00:00:00Z" })).status, 400);
    assert.equal((await send("/tenants/p1234567/status", "PATCH", { status: "SUSPENDED", expiresAt: future })).status, 200);
    assert.equal(calls, 2);
  } finally {
    if (previousAppOrigin === undefined) delete process.env.APP_ORIGIN;
    else process.env.APP_ORIGIN = previousAppOrigin;
    server.close();
    await once(server, "close");
  }
});

test("production provisioning requires credentials and returns a usable temporary password without a test flag", async () => {
  const previousAppOrigin = process.env.APP_ORIGIN;
  process.env.APP_ORIGIN = "https://rsch.my.id";
  let hash = "";
  const app = express();
  app.use(internalProvisionRouter({ provision: async (_data, passwordHash) => { hash = passwordHash; return "tenant-id"; }, updateStatus: async () => false, getTheme: async () => null, updateTheme: async () => 0 }, { secret: () => "secret" }));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const url = `http://127.0.0.1:${address.port}/provision`;
    assert.equal((await fetch(url, { method: "POST" })).status, 401);
    const headers = { authorization: "Bearer secret", "content-type": "application/json" };
    assert.equal((await fetch(url, { method: "POST", headers: { ...headers, origin: "https://example.invalid" }, body: JSON.stringify(valid) })).status, 403);
    const response = await fetch(url, { method: "POST", headers, body: JSON.stringify(valid) });
    assert.equal(response.status, 201);
    assert.equal(response.headers.get("cache-control"), "no-store");
    const result = await response.json();
    assert.deepEqual(Object.keys(result).sort(), ["initialUsername", "loginUrl", "success", "temporaryPassword", "tenantId"].sort());
    assert.equal(result.success, true);
    assert.equal(result.tenantId, "tenant-id");
    assert.equal(result.loginUrl, "https://sekolahuji.rsch.my.id/login");
    assert.equal(result.initialUsername, "admin@example.invalid");
    assert.match(result.temporaryPassword, /^[A-Za-z0-9_-]{24}$/);
    assert.ok(await verifyPassword(result.temporaryPassword, hash));
    assert.equal((await fetch(`http://127.0.0.1:${address.port}/health`, { headers })).status, 200);
  } finally {
    if (previousAppOrigin === undefined) delete process.env.APP_ORIGIN;
    else process.env.APP_ORIGIN = previousAppOrigin;
    server.close();
    await once(server, "close");
  }
});

test("internal health and status changes require server authentication without flags", async () => {
  let calls = 0;
  const app = express();
  app.use(internalProvisionRouter({
    provision: async () => { calls++; return "tenant-id"; },
    updateStatus: async () => { calls++; return true; },
    getTheme: async () => null,
    updateTheme: async () => 0,
  }, { secret: () => "secret" }));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const base = `http://127.0.0.1:${address.port}`;
    const headers = { authorization: "Bearer secret", "content-type": "application/json" };
    assert.equal((await fetch(`${base}/health`)).status, 401);
    assert.equal((await fetch(`${base}/health`, { headers })).status, 200);
    assert.equal((await fetch(`${base}/provision`, { method: "POST", headers: { ...headers, origin: "https://lms.example.invalid" }, body: JSON.stringify(valid) })).status, 403);
    assert.equal((await fetch(`${base}/provision`, { method: "POST", headers, body: JSON.stringify(valid) })).status, 201);
    assert.equal((await fetch(`${base}/tenants/P1234567/status`, { method: "PATCH", headers, body: JSON.stringify({ status: "SUSPENDED", expiresAt: future }) })).status, 200);
    assert.equal(calls, 2);
  } finally {
    server.close();
    await once(server, "close");
  }
});

test("conflicts and missing tenants are surfaced without success-shaped responses", async () => {
  const app = express();
  app.use(internalProvisionRouter({
    provision: async () => { throw new ProvisionConflict("NPSN sudah terdaftar."); },
    updateStatus: async () => false,
    getTheme: async () => null,
    updateTheme: async () => 0,
  }, { secret: () => "secret" }));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const base = `http://127.0.0.1:${address.port}`;
    const headers = { authorization: "Bearer secret", "content-type": "application/json" };
    const conflict = await fetch(`${base}/provision`, { method: "POST", headers, body: JSON.stringify(valid) });
    assert.equal(conflict.status, 409);
    assert.equal((await conflict.json()).error, "NPSN sudah terdaftar.");
    const missing = await fetch(`${base}/tenants/P1234567/status`, { method: "PATCH", headers, body: JSON.stringify({ status: "SUSPENDED", expiresAt: future }) });
    assert.equal(missing.status, 404);
  } finally {
    server.close();
    await once(server, "close");
  }
});

test("theme webhook requires server credentials and an unambiguous valid target", async () => {
  const calls: { theme: string; id: string | null; npsn?: string }[] = [];
  const app = express().use(internalProvisionRouter({
    provision: async () => "unused",
    updateStatus: async () => false,
    getTheme: async (npsn) => npsn === "P1234567" ? "emerald" : null,
    updateTheme: async (theme, id, npsn) => { calls.push({ theme, id, npsn }); return id === "missing" ? 0 : id || npsn ? 1 : 3; },
  }, { secret: () => "secret" }));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address(); assert.ok(address && typeof address !== "string");
    const send = (body: object, auth = "Bearer secret", origin?: string) => fetch(`http://127.0.0.1:${address.port}/tenant-theme`, {
      method: "PATCH", headers: { authorization: auth, "content-type": "application/json", ...(origin ? { origin } : {}) }, body: JSON.stringify(body),
    });
    assert.equal((await send({ sekolahId: "a", themeKey: "ocean" }, "")).status, 401);
    const url = `http://127.0.0.1:${address.port}/tenant-theme`;
    assert.equal((await fetch(`${url}?npsn=P1234567`)).status, 401);
    assert.deepEqual(await (await fetch(`${url}/capabilities`, { headers: { authorization: "Bearer secret" } })).json(), { success: true, bulkScope: "active-unexpired" });
    assert.deepEqual(await (await fetch(`${url}?npsn=P1234567`, { headers: { authorization: "Bearer secret" } })).json(), { success: true, themeKey: "emerald" });
    assert.equal((await fetch(`${url}?npsn=P0000000`, { headers: { authorization: "Bearer secret" } })).status, 404);
    assert.equal((await send({ applyToAll: true, themeKey: "dark" }, "Bearer secret", "https://example.invalid")).status, 403);
    for (const body of [{ themeKey: "dark" }, { sekolahId: "a", applyToAll: true, themeKey: "ocean" }, { npsn: "P1234567", sekolahId: "a", themeKey: "ocean" }, { applyToAll: false, themeKey: "ocean" }, { sekolahId: "a", themeKey: "invalid" }, { sekolahId: " ", themeKey: "ocean" }]) assert.equal((await send(body)).status, 400);
    assert.equal(calls.length, 0);
    assert.equal((await send({ sekolahId: "missing", themeKey: "dark" })).status, 404);
    assert.deepEqual(await (await send({ sekolahId: "a", themeKey: "emerald" })).json(), { success: true, updated: 1 });
    assert.deepEqual(await (await send({ npsn: "P1234567", themeKey: "dark" })).json(), { success: true, updated: 1 });
    assert.deepEqual(await (await send({ applyToAll: true, themeKey: "sunset" })).json(), { success: true, updated: 3 });
    assert.deepEqual(calls, [{ theme: "dark", id: "missing", npsn: undefined }, { theme: "emerald", id: "a", npsn: undefined }, { theme: "dark", id: null, npsn: "P1234567" }, { theme: "sunset", id: null, npsn: undefined }]);
  } finally { server.close(); await once(server, "close"); }
});

test("GET /api/internal/tenants requires Bearer MASTER_PROVISION_SECRET and returns { success: true, tenants }", async () => {
  const sampleTenants = [
    {
      id: "tenant-1",
      tenantId: "tenant-1",
      nama: "PKBM Armilla Nusa",
      institutionName: "PKBM Armilla Nusa",
      npsn: "P2964285",
      slug: "armillanusa",
      subdomain: "armillanusa",
      status: "ACTIVE",
      plan: "pro",
      planTier: "pro" as const,
      expiresAt: future,
      themeKey: "ocean",
      adminName: "Admin PKBM",
      adminEmail: "admin@armilla.invalid",
      adminPhone: "08123456789",
      kabupatenKota: "Kabupaten Kuningan",
      totalSiswa: 120,
      totalGuru: 12,
      createdAt: "2026-01-01T00:00:00.000Z",
    },
  ];
  const app = express();
  app.use("/api/internal", internalProvisionRouter({
    provision: async () => "unused",
    updateStatus: async () => false,
    getTheme: async () => null,
    updateTheme: async () => 0,
    listTenants: async () => sampleTenants,
  }, { secret: () => "master-secret-123" }));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const url = `http://127.0.0.1:${address.port}/api/internal/tenants`;
    assert.equal((await fetch(url)).status, 401);
    assert.equal((await fetch(url, { headers: { authorization: "Bearer wrong-secret" } })).status, 401);
    assert.equal((await fetch(url, { headers: { authorization: "Bearer master-secret-123", origin: "https://example.invalid" } })).status, 403);
    const res = await fetch(url, { headers: { authorization: "Bearer master-secret-123" } });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("cache-control"), "no-store");
    assert.deepEqual(await res.json(), { success: true, tenants: sampleTenants });
    const filtered = await fetch(`${url}?npsn=P2964285`, { headers: { authorization: "Bearer master-secret-123" } });
    assert.equal(filtered.status, 200);
    assert.equal((await filtered.json()).tenants.length, 1);
  } finally {
    server.close();
    await once(server, "close");
  }
});

test("theme updates target active schools or only the specified school", async () => {
  if (!process.env.DATABASE_URL) process.env.DATABASE_URL = "postgresql://test:test@127.0.0.1:5432/test";
  const { prisma } = await import("./db.js");
  const calls: object[] = [];
  const delegate = prisma.sekolah;
  const original = Object.getOwnPropertyDescriptor(delegate, "updateMany");
  Object.defineProperty(delegate, "updateMany", { configurable: true, value: async (args: object) => { calls.push(args); return { count: 2 }; } });
  try {
    const store = prismaInternalStore(prisma);
    const before = Date.now();
    await store.updateTheme("dark", null);
    await store.updateTheme("emerald", "school-a");
    await store.updateTheme("sunset", null, "P1234567");
    const bulk = calls[0] as { where: { status: string; OR: [{ expiresAt: null }, { expiresAt: { gt: Date } }] }; data: object };
    assert.equal(bulk.where.status, "ACTIVE");
    assert.equal(bulk.where.OR[0].expiresAt, null);
    assert.ok(bulk.where.OR[1].expiresAt.gt.getTime() >= before && bulk.where.OR[1].expiresAt.gt.getTime() <= Date.now());
    assert.deepEqual(bulk.data, { themeKey: "dark" });
    assert.deepEqual(calls.slice(1), [
      { where: { id: "school-a" }, data: { themeKey: "emerald" } },
      { where: { npsn: "P1234567" }, data: { themeKey: "sunset" } },
    ]);
  } finally {
    if (original) Object.defineProperty(delegate, "updateMany", original);
    else Reflect.deleteProperty(delegate, "updateMany");
  }
});

test("tenant access denies suspension and expiry while preserving legacy schools", () => {
  const now = new Date("2026-01-01T00:00:00Z");
  assert.equal(tenantAccessible(null, now), false);
  assert.equal(tenantAccessible({ status: "ACTIVE", expiresAt: null }, now), true);
  assert.equal(tenantAccessible({ status: "SUSPENDED", expiresAt: new Date(future) }, now), false);
  assert.equal(tenantAccessible({ status: "ACTIVE", expiresAt: now }, now), false);
  assert.equal(tenantAccessible({ status: "ACTIVE", expiresAt: new Date(future) }, now), true);
});

test("internal 2-way sync supports slug numeric suffixes, TRIAL status, payment DP/LUNAS, and idempotent tenant deletion", async () => {
  const taken = new Set(["armillanusa", "armillanusa1"]);
  const nextSlug = await resolveUniqueSchoolSlug(async (c) => taken.has(c), "armillanusa");
  assert.equal(nextSlug, "armillanusa2");

  const deletedTargets: string[] = [];
  const recordedPayments: Array<{ reference: string; status: string; amount: number }> = [];
  let deletedOnce = false;

  const app = express().use(
    "/api/internal",
    internalProvisionRouter(
      {
        provision: async (data) => ({ tenantId: "t-1", subdomain: `${data.subdomain}1` }),
        updateStatus: async () => true,
        getTheme: async () => null,
        updateTheme: async () => 0,
        recordPayment: async (input) => {
          const dup = recordedPayments.some((p) => p.reference === input.reference && p.status === input.status);
          if (!dup) recordedPayments.push({ reference: input.reference, status: input.status, amount: input.amount });
          return {
            sekolahId: "t-1",
            nama: "PKBM Uji",
            npsn: input.npsn,
            slug: "pkbmuji",
            status: "ACTIVE",
            plan: input.plan ?? "pro",
            expiresAt: future,
            paymentStatus: input.status,
            reference: input.reference,
            idempotent: dup,
          };
        },
        deleteTenant: async (id) => {
          const key = id.npsn || id.slug || id.sekolahId || "";
          if (deletedOnce) return { deleted: false, alreadyDeleted: true };
          deletedOnce = true;
          deletedTargets.push(key);
          return { deleted: true, alreadyDeleted: false, sekolahId: "t-1", nama: "PKBM Uji", npsn: id.npsn, slug: "pkbmuji" };
        },
      },
      { secret: () => "sync-secret" },
    ),
  );
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const base = `http://127.0.0.1:${address.port}/api/internal`;
    const headers = { authorization: "Bearer sync-secret", "content-type": "application/json" };

    // TRIAL status with YYYY-MM-DD date
    const trialRes = await fetch(`${base}/tenants/P1234567/status`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ status: "TRIAL", expiresAt: "2099-12-31" }),
    });
    assert.equal(trialRes.status, 200);

    // Payment DP -> 201, repeat DP -> 200 idempotent
    const dp1 = await fetch(`${base}/tenants/P1234567/payment`, {
      method: "POST",
      headers,
      body: JSON.stringify({ reference: "INV-DP-01", amount: 500000, status: "DP", method: "Transfer Bank", plan: "Pro" }),
    });
    assert.equal(dp1.status, 201);
    const dp2 = await fetch(`${base}/tenants/P1234567/payment`, {
      method: "POST",
      headers,
      body: JSON.stringify({ reference: "INV-DP-01", amount: 500000, status: "DP", method: "Transfer Bank", plan: "Pro" }),
    });
    assert.equal(dp2.status, 200);
    assert.equal((await dp2.json()).idempotent, true);

    // Delete tenant -> deleted: true, repeat -> alreadyDeleted: true (idempotent)
    const del1 = await fetch(`${base}/tenants/P1234567`, { method: "DELETE", headers });
    assert.equal(del1.status, 200);
    assert.equal((await del1.json()).deleted, true);
    const del2 = await fetch(`${base}/tenants/P1234567`, { method: "DELETE", headers });
    assert.equal(del2.status, 200);
    assert.equal((await del2.json()).alreadyDeleted, true);
    assert.deepEqual(deletedTargets, ["P1234567"]);
  } finally {
    server.close();
    await once(server, "close");
  }
});

test("status webhook supports TRIAL, slug targets, and combined plan + status updates", async () => {
  const statusCalls: Array<{
    npsn: string;
    dbStatus: string;
    rawSubStatus?: string;
    slug?: string | null;
  }> = [];
  const planCalls: Array<{ plan: string; npsn: string | null; slug: string | null }> = [];

  const app = express().use(
    internalProvisionRouter(
      {
        provision: async (data) => ({ tenantId: "provisioned-1", subdomain: data.subdomain }),
        async updateStatus(npsn, dbStatus, _expiresAt, rawSubscriptionStatus, target) {
          statusCalls.push({
            npsn,
            dbStatus,
            rawSubStatus: rawSubscriptionStatus,
            slug: target?.slug ?? null,
          });
          return true;
        },
        async getTheme() {
          return null;
        },
        async updateTheme() {
          return 0;
        },
        async updatePlan(data) {
          planCalls.push({ plan: data.plan, npsn: data.npsn, slug: data.slug });
          return {
            id: "school-1",
            nama: "PKBM Bangkit Mandiri",
            slug: data.slug ?? "bangkit-mandiri",
            npsn: data.npsn ?? "P9996315",
            plan: data.plan,
          };
        },
      },
      { secret: () => "secret" },
    ),
  );

  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const base = `http://127.0.0.1:${address.port}`;
    const headers = { authorization: "Bearer secret", "content-type": "application/json" };

    // 1) TRIAL status update with plan by NPSN
    const trialRes = await fetch(`${base}/tenants/P9996315/status`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ status: "TRIAL", plan: "Pro", expiresAt: future }),
    });
    assert.equal(trialRes.status, 200);
    const trialJson = (await trialRes.json()) as { status: string; plan: string };
    assert.equal(trialJson.status, "TRIAL");
    assert.equal(trialJson.plan, "pro");

    // 2) Status update by subdomain slug without explicit expiresAt
    const slugRes = await fetch(`${base}/tenants/bangkit-mandiri`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ status: "TRIAL" }),
    });
    assert.equal(slugRes.status, 200);

    // 3) Combined plan + status payload sent to /tenants/:npsn/plan
    const planWithStatusRes = await fetch(`${base}/tenants/P9996315/plan`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ plan: "Reguler", status: "ACTIVE", expiresAt: future }),
    });
    assert.equal(planWithStatusRes.status, 200);

    // 4) Switching an EXPIRED tenant to TRIAL with an old past expiresAt still succeeds cleanly
    const expiredToTrialRes = await fetch(`${base}/tenants/P9996315/status`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ status: "TRIAL", expiresAt: "2000-01-01T00:00:00Z" }),
    });
    assert.equal(expiredToTrialRes.status, 200);

    // 5) INACTIVE status on /tenants/:npsn/plan normalizes to SUSPENDED
    const inactivePlanRes = await fetch(`${base}/tenants/P9996315/plan`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ plan: "Basic", status: "INACTIVE" }),
    });
    assert.equal(inactivePlanRes.status, 200);

    // 6) POST /provision with status: "TRIAL" triggers TRIAL subscription sync immediately
    const provisionTrialRes = await fetch(`${base}/provision`, {
      method: "POST",
      headers,
      body: JSON.stringify({ ...valid, status: "TRIAL" }),
    });
    assert.equal(provisionTrialRes.status, 201);

    assert.equal(statusCalls.length, 6);
    assert.equal(statusCalls[0].rawSubStatus, "TRIAL");
    assert.equal(statusCalls[0].dbStatus, "ACTIVE");
    assert.equal(statusCalls[1].slug, "bangkit-mandiri");
    assert.equal(statusCalls[2].rawSubStatus, "ACTIVE");
    assert.equal(statusCalls[3].rawSubStatus, "TRIAL");
    assert.equal(statusCalls[3].dbStatus, "ACTIVE");
    assert.equal(statusCalls[4].rawSubStatus, "SUSPENDED");
    assert.equal(statusCalls[4].dbStatus, "SUSPENDED");
    assert.equal(statusCalls[5].rawSubStatus, "TRIAL");
    assert.equal(statusCalls[5].dbStatus, "ACTIVE");
    assert.equal(planCalls.length, 3);
  } finally {
    server.close();
    await once(server, "close");
  }
});

test("PATCH and DELETE /api/internal/tenants accept all 3 secret headers and delete by npsn, subdomain, or email", async () => {
  const deletedPayloads: Array<{ sekolahId?: string | null; npsn?: string | null; slug?: string | null; email?: string | null }> = [];
  const planUpdates: Array<{ npsn: string | null; slug: string | null; plan: string }> = [];

  const app = express();
  app.use(
    "/api/internal",
    internalProvisionRouter(
      {
        provision: async () => "unused",
        updateStatus: async () => true,
        getTheme: async () => null,
        updateTheme: async () => 0,
        updatePlan: async (data) => {
          planUpdates.push({ npsn: data.npsn, slug: data.slug, plan: data.plan });
          return {
            id: "school-test-1",
            nama: "PKBM Uji",
            slug: data.slug ?? "pkbmuji",
            npsn: data.npsn ?? "P1234567",
            plan: data.plan,
          };
        },
        deleteTenant: async (identifier) => {
          deletedPayloads.push(identifier);
          return {
            deleted: true,
            alreadyDeleted: false,
            sekolahId: "school-test-1",
            nama: "PKBM Uji",
            npsn: identifier.npsn ?? "P1234567",
            slug: identifier.slug ?? "pkbmuji",
          };
        },
      },
      { secret: () => "master-provision-secret-2026" },
    ),
  );

  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const url = `http://127.0.0.1:${address.port}/api/internal/tenants`;

    // Unauthorized without header or with wrong token
    assert.equal((await fetch(url, { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ npsn: "P1234567" }) })).status, 401);
    assert.equal((await fetch(url, { method: "DELETE", headers: { "X-Master-Provision-Secret": "wrong", "content-type": "application/json" }, body: JSON.stringify({ npsn: "P1234567" }) })).status, 401);

    // 1) PATCH with X-Master-Provision-Secret
    const patchRes = await fetch(url, {
      method: "PATCH",
      headers: { "X-Master-Provision-Secret": "master-provision-secret-2026", "content-type": "application/json" },
      body: JSON.stringify({ npsn: "P1234567", plan: "pro" }),
    });
    assert.equal(patchRes.status, 200);
    assert.equal((await patchRes.json()).success, true);

    // 2) DELETE by npsn via Authorization: Bearer
    const delByNpsn = await fetch(url, {
      method: "DELETE",
      headers: { Authorization: "Bearer master-provision-secret-2026", "content-type": "application/json" },
      body: JSON.stringify({ npsn: "P1234567" }),
    });
    assert.equal(delByNpsn.status, 200);
    assert.equal((await delByNpsn.json()).success, true);

    // 3) DELETE by subdomain via X-Rasyatech-Master-Key
    const delBySubdomain = await fetch(url, {
      method: "DELETE",
      headers: { "X-Rasyatech-Master-Key": "master-provision-secret-2026", "content-type": "application/json" },
      body: JSON.stringify({ subdomain: "pkbmuji" }),
    });
    assert.equal(delBySubdomain.status, 200);
    assert.equal((await delBySubdomain.json()).success, true);

    // 4) DELETE by email via X-Master-Provision-Secret (JSON body)
    const delByEmail = await fetch(url, {
      method: "DELETE",
      headers: { "X-Master-Provision-Secret": "master-provision-secret-2026", "content-type": "application/json" },
      body: JSON.stringify({ email: "Uji@Example.Invalid" }),
    });
    assert.equal(delByEmail.status, 200);
    assert.equal((await delByEmail.json()).success, true);

    // 5) DELETE by query string (?email=...)
    const delByQuery = await fetch(`${url}?email=${encodeURIComponent("query@example.invalid")}`, {
      method: "DELETE",
      headers: { "X-Master-Provision-Secret": "master-provision-secret-2026" },
    });
    assert.equal(delByQuery.status, 200);
    assert.equal((await delByQuery.json()).success, true);

    assert.equal(planUpdates.length, 1);
    assert.deepEqual(deletedPayloads, [
      { sekolahId: null, npsn: "P1234567", slug: null, email: null },
      { sekolahId: null, npsn: null, slug: "pkbmuji", email: null },
      { sekolahId: null, npsn: null, slug: null, email: "uji@example.invalid" },
      { sekolahId: null, npsn: null, slug: null, email: "query@example.invalid" },
    ]);
  } finally {
    server.close();
    await once(server, "close");
  }
});

test("provisioning is atomic and database constraints reject duplicates", { skip: process.env.RUN_PROVISION_INTEGRATION !== "1", timeout: 60000 }, async () => {
  const { prisma, pool, loginPool } = await import("./db.js");
  const { randomUUID } = await import("node:crypto");
  const id = randomUUID();
  const npsn = `P${String(Math.floor(Math.random() * 10000000)).padStart(7, "0")}`;
  const data = { ...valid, institutionName: id, npsn, subdomain: `test-${id}`, adminEmail: `${id}@example.invalid`, expiresAt: new Date(future) };
  const store = prismaInternalStore(prisma);
  try {
    const provisionResult = await store.provision(data, "hash");
    const tenantId = typeof provisionResult === "string" ? provisionResult : provisionResult.tenantId;
    const school = await prisma.sekolah.findUniqueOrThrow({ where: { id: tenantId } });
    const adminCount = await prisma.akun.count({ where: { sekolahId: tenantId } });
    assert.equal(school.status, "ACTIVE");
    assert.equal(adminCount, 1);
    await assert.rejects(() => store.provision({ ...data, subdomain: `other-${id}` }, "hash"), /NPSN/);
    await assert.rejects(() => store.provision({ ...data, npsn: "K0000000" }, "hash"), /Subdomain/);
    assert.equal(await store.updateStatus(npsn, "SUSPENDED", new Date(future)), true);
    assert.equal((await prisma.sekolah.findUniqueOrThrow({ where: { id: tenantId } })).status, "SUSPENDED");
  } finally {
    await prisma.akun.deleteMany({ where: { email: data.adminEmail } });
    await prisma.sekolah.deleteMany({ where: { slug: data.subdomain } });
    await prisma.$disconnect();
    await Promise.all([pool.end(), loginPool.end()]);
  }
});
