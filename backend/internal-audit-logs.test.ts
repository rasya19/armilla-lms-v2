import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import type { AddressInfo } from "node:net";
import {
  internalAuditLogsRoutes,
  parseAuditLimit,
  parseAuditSince,
  type LmsAuditLogItem,
} from "./internal-audit-logs.js";

const origProvisionSecret = process.env.MASTER_PROVISION_SECRET;
const origMasterApiKey = process.env.RASYATECH_MASTER_API_KEY;

afterEach(() => {
  if (origProvisionSecret === undefined) delete process.env.MASTER_PROVISION_SECRET;
  else process.env.MASTER_PROVISION_SECRET = origProvisionSecret;
  if (origMasterApiKey === undefined) delete process.env.RASYATECH_MASTER_API_KEY;
  else process.env.RASYATECH_MASTER_API_KEY = origMasterApiKey;
});

const SAMPLE_LOGS: LmsAuditLogItem[] = [
  {
    eventId: "pkbm_lms_pay_002",
    source: "pkbm-lms",
    action: "PAYMENT_LUNAS",
    actor: "Admin PKBM Bangkit Mandiri",
    entityType: "pembayaran_langganan",
    entityId: "002",
    tenantName: "PKBM Bangkit Mandiri",
    tenantNpsn: "P9996315",
    module: "LMS PKBM · Pembayaran Langganan",
    status: "SUCCESS",
    reason: null,
    details: "Paket Pro (12 Bulan) (QRIS_DYNAMIC) · Rp 2.000.000",
    beforeValue: null,
    afterValue: { status: "PAID", amount: 2_000_000 },
    occurredAt: "2026-12-03T16:00:00.000Z",
  },
  {
    eventId: "pkbm_lms_softdel_001",
    source: "pkbm-lms",
    action: "SOFT_DELETE_DATA",
    actor: "Operator PKBM",
    entityType: "siswa",
    entityId: "001",
    tenantName: "PKBM Bangkit Mandiri",
    tenantNpsn: "P9996315",
    module: "LMS PKBM · Data Warga Belajar",
    status: "WARNING",
    reason: "Data duplikat",
    details: "Soft delete record warga belajar duplikat",
    beforeValue: { status: "ACTIVE" },
    afterValue: { status: "DELETED" },
    occurredAt: "2026-12-01T10:00:00.000Z",
  },
];

async function withServer(
  fn: (baseUrl: string, captured: { since: Date | null; limit: number }[]) => Promise<void>,
) {
  const captured: { since: Date | null; limit: number }[] = [];
  const app = express();
  app.use(
    "/api/internal/audit-logs",
    internalAuditLogsRoutes({
      async listLogs(params) {
        captured.push(params);
        const sinceMs = params.since ? params.since.getTime() : null;
        return SAMPLE_LOGS.filter((item) =>
          sinceMs === null ? true : Date.parse(item.occurredAt) >= sinceMs,
        ).slice(0, params.limit);
      },
    }),
  );

  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const { port } = server.address() as AddressInfo;
  try {
    await fn(`http://127.0.0.1:${port}`, captured);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

describe("GET /api/internal/audit-logs", () => {
  it("clamps limit (1..500, default 200) and validates since ISO timestamps", () => {
    assert.equal(parseAuditLimit(undefined), 200);
    assert.equal(parseAuditLimit("0"), 1);
    assert.equal(parseAuditLimit("-5"), 1);
    assert.equal(parseAuditLimit("9999"), 500);
    assert.equal(parseAuditLimit("75"), 75);

    assert.deepEqual(parseAuditSince(undefined), { ok: true, value: null });
    const validSince = parseAuditSince("2026-12-02T00:00:00.000Z");
    assert.equal(validSince.ok, true);
    const badSince = parseAuditSince("bukan-tanggal");
    assert.equal(badSince.ok, false);
  });

  it("returns 401 JSON when token is missing or invalid", async () => {
    process.env.MASTER_PROVISION_SECRET = "super-secret-provision-key";
    process.env.RASYATECH_MASTER_API_KEY = "super-secret-master-api-key";

    await withServer(async (baseUrl) => {
      const noAuth = await fetch(`${baseUrl}/api/internal/audit-logs`);
      assert.equal(noAuth.status, 401);
      assert.equal(noAuth.headers.get("cache-control"), "no-store");
      const noAuthBody = (await noAuth.json()) as { success: boolean; error: string };
      assert.equal(noAuthBody.success, false);

      const wrongAuth = await fetch(`${baseUrl}/api/internal/audit-logs`, {
        headers: { Authorization: "Bearer wrong-token" },
      });
      assert.equal(wrongAuth.status, 401);
    });
  });

  it("returns 200 JSON with Bearer token and supports X-Rasyatech-Master-Key, since, and limit", async () => {
    process.env.MASTER_PROVISION_SECRET = "super-secret-provision-key";
    process.env.RASYATECH_MASTER_API_KEY = "super-secret-master-api-key";

    await withServer(async (baseUrl, captured) => {
      const res = await fetch(`${baseUrl}/api/internal/audit-logs?limit=150`, {
        headers: { Authorization: "Bearer super-secret-provision-key" },
      });
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("cache-control"), "no-store");
      const body = (await res.json()) as {
        success: boolean;
        source: string;
        count: number;
        logs: LmsAuditLogItem[];
      };
      assert.equal(body.success, true);
      assert.equal(body.source, "pkbm-lms");
      assert.equal(body.count, 2);
      assert.equal(body.logs[0].eventId, "pkbm_lms_pay_002");
      assert.equal(body.logs[0].tenantNpsn, "P9996315");
      assert.equal(captured[0].limit, 150);

      // Incremental sync with since + X-Rasyatech-Master-Key
      const incRes = await fetch(
        `${baseUrl}/api/internal/audit-logs?since=${encodeURIComponent("2026-12-02T00:00:00.000Z")}&limit=999`,
        {
          headers: { "X-Rasyatech-Master-Key": "super-secret-master-api-key" },
        },
      );
      assert.equal(incRes.status, 200);
      const incBody = (await incRes.json()) as { count: number; logs: LmsAuditLogItem[] };
      assert.equal(incBody.count, 1);
      assert.equal(incBody.logs[0].eventId, "pkbm_lms_pay_002");
      assert.equal(captured[1].limit, 500);

      // Invalid since -> 400
      const badRes = await fetch(`${baseUrl}/api/internal/audit-logs?since=invalid-date`, {
        headers: { Authorization: "Bearer super-secret-provision-key" },
      });
      assert.equal(badRes.status, 400);
    });
  });
});
