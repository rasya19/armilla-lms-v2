import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import { summarizeLocalBillingPayments, syncPaymentToMasterAdmin } from "./master-billing-sync.js";

const origUrl = process.env.MASTER_ADMIN_URL;
const origKey = process.env.RASYATECH_MASTER_API_KEY;
const origRegUrl = process.env.MASTER_ADMIN_REGISTRATION_URL;
const origSecret = process.env.MASTER_PROVISION_SECRET;

afterEach(() => {
  if (origUrl === undefined) delete process.env.MASTER_ADMIN_URL;
  else process.env.MASTER_ADMIN_URL = origUrl;
  if (origKey === undefined) delete process.env.RASYATECH_MASTER_API_KEY;
  else process.env.RASYATECH_MASTER_API_KEY = origKey;
  if (origRegUrl === undefined) delete process.env.MASTER_ADMIN_REGISTRATION_URL;
  else process.env.MASTER_ADMIN_REGISTRATION_URL = origRegUrl;
  if (origSecret === undefined) delete process.env.MASTER_PROVISION_SECRET;
  else process.env.MASTER_PROVISION_SECRET = origSecret;
});

describe("syncPaymentToMasterAdmin", () => {
  it("skips gracefully when MASTER_ADMIN_URL or API key is not configured", async () => {
    delete process.env.MASTER_ADMIN_URL;
    delete process.env.MASTER_ADMIN_REGISTRATION_URL;
    delete process.env.RASYATECH_MASTER_API_KEY;
    delete process.env.MASTER_PROVISION_SECRET;

    const result = await syncPaymentToMasterAdmin({
      orderId: "SIPUT-PKBM-001",
      amount: 1_000_000,
      status: "PENDING",
    });

    assert.equal(result.synced, false);
    assert.equal(result.skipped, true);
  });

  it("pushes PENDING QRIS_DYNAMIC transaction with merchant and NMID metadata to Master Admin", async () => {
    process.env.MASTER_ADMIN_URL = "https://rsch.web.id";
    process.env.RASYATECH_MASTER_API_KEY = "test-master-secret-123";

    let capturedUrl = "";
    let capturedAuth = "";
    let capturedBody: Record<string, unknown> = {};

    const mockFetch = (async (url: string | URL | Request, init?: RequestInit) => {
      capturedUrl = String(url);
      const headers = init?.headers as Record<string, string>;
      capturedAuth = headers.Authorization || "";
      capturedBody = JSON.parse(String(init?.body || "{}")) as Record<string, unknown>;
      return new Response(
        JSON.stringify({
          success: true,
          created: true,
          idempotent: false,
          transaction: { id: "tx-qris-1" },
        }),
        { status: 201, headers: { "Content-Type": "application/json" } },
      );
    }) as typeof fetch;

    const result = await syncPaymentToMasterAdmin(
      {
        orderId: "SIPUT-PRO-BANGKIT-12345",
        reference: "SIPUT-PRO-BANGKIT-12345",
        npsn: "P9996315",
        subdomain: "pkbm-bangkit-mandiri1",
        schoolName: "PKBM Bangkit Mandiri",
        amount: 1_000_000,
        totalAmount: 2_000_000,
        paidAt: "2026-12-03T04:00:00.000Z",
        method: "QRIS Dinamis",
        provider: "QRIS_DYNAMIC",
        merchantName: "RASYATECH DIGITAL ZENITH",
        nmid: "ID1026653981021",
        plan: "pro",
        planLabel: "Paket Pro (12 Bulan) (DP)",
        status: "PENDING",
      },
      mockFetch,
    );

    assert.equal(result.synced, true);
    assert.equal(result.created, true);
    assert.equal(result.transactionId, "tx-qris-1");
    assert.equal(capturedUrl, "https://rsch.web.id/api/ecosystem/payments");
    assert.equal(capturedAuth, "Bearer test-master-secret-123");
    assert.equal(capturedBody.orderId, "SIPUT-PRO-BANGKIT-12345");
    assert.equal(capturedBody.status, "PENDING");
    assert.equal(capturedBody.amount, 1_000_000);
    assert.equal(capturedBody.date, "2026-12-03");
    assert.equal(capturedBody.method, "QRIS Dinamis");
    assert.equal(capturedBody.provider, "QRIS_DYNAMIC");
    assert.equal(capturedBody.merchantName, "RASYATECH DIGITAL ZENITH");
    assert.equal(capturedBody.nmid, "ID1026653981021");
    assert.equal(capturedBody.product, "lms");
  });

  it("handles Master Admin HTTP errors gracefully without throwing", async () => {
    process.env.MASTER_ADMIN_URL = "https://rsch.web.id";
    process.env.RASYATECH_MASTER_API_KEY = "test-master-secret-123";

    const mockFetch = (async () =>
      new Response(JSON.stringify({ success: false, error: "Unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      })) as typeof fetch;

    const result = await syncPaymentToMasterAdmin(
      {
        orderId: "SIPUT-PRO-ERR-1",
        amount: 2_000_000,
        status: "LUNAS",
      },
      mockFetch,
    );

    assert.equal(result.synced, false);
    assert.equal(result.statusCode, 401);
    assert.equal(result.error, "Unauthorized");
  });
});

describe("summarizeLocalBillingPayments (DP -> Pelunasan & anti-double-counting)", () => {
  const baseDate = new Date("2026-12-03T05:00:00.000Z");

  it("excludes PENDING and FAILED bills from paidAmount and payments list", () => {
    const summary = summarizeLocalBillingPayments(2_000_000, "PKBM Bangkit Mandiri", [
      {
        id: "p1",
        merchantOrderId: "ORD-PEND-1",
        reference: "ORD-PEND-1",
        planLabel: "Paket Pro (12 Bulan) (DP)",
        amount: 1_000_000,
        paymentMethod: "QRIS Dinamis",
        provider: "QRIS_DYNAMIC",
        status: "PENDING",
        paidAt: null,
        createdAt: baseDate,
      },
      {
        id: "p2",
        merchantOrderId: "ORD-FAIL-1",
        reference: "ORD-FAIL-1",
        planLabel: "Paket Pro (12 Bulan)",
        amount: 2_000_000,
        paymentMethod: "DUITKU",
        provider: "DUITKU",
        status: "FAILED",
        paidAt: null,
        createdAt: baseDate,
      },
    ]);

    assert.equal(summary.totalAmount, 2_000_000);
    assert.equal(summary.paidAmount, 0);
    assert.equal(summary.remainingAmount, 2_000_000);
    assert.equal(summary.paymentStatus, "unpaid");
    assert.equal(summary.payments.length, 0);
  });

  it("counts only confirmed 50% DP as partial without shrinking totalAmount", () => {
    const summary = summarizeLocalBillingPayments(2_000_000, "PKBM Bangkit Mandiri", [
      {
        id: "p-dp",
        merchantOrderId: "ORD-DP-1",
        reference: "ORD-DP-1",
        planLabel: "Paket Pro (12 Bulan) (DP)",
        amount: 1_000_000,
        paymentMethod: "QRIS Dinamis",
        provider: "QRIS_DYNAMIC",
        status: "DP",
        paidAt: baseDate,
        createdAt: baseDate,
      },
    ]);

    assert.equal(summary.totalAmount, 2_000_000);
    assert.equal(summary.paidAmount, 1_000_000);
    assert.equal(summary.remainingAmount, 1_000_000);
    assert.equal(summary.paymentStatus, "partial");
    assert.equal(summary.payments.length, 1);
    assert.equal(summary.payments[0].status, "DP");
  });

  it("sums DP + Pelunasan to LUNAS and deduplicates repeated references", () => {
    const summary = summarizeLocalBillingPayments(2_000_000, "PKBM Bangkit Mandiri", [
      {
        id: "p-lunas",
        merchantOrderId: "ORD-DP-1-PELUNASAN",
        reference: "ORD-DP-1-PELUNASAN",
        planLabel: "Paket Pro (12 Bulan) (Pelunasan)",
        amount: 1_000_000,
        paymentMethod: "QRIS Dinamis",
        provider: "QRIS_DYNAMIC",
        status: "PAID",
        paidAt: baseDate,
        createdAt: baseDate,
      },
      {
        id: "p-lunas-dup",
        merchantOrderId: "ORD-DP-1-PELUNASAN",
        reference: "ORD-DP-1-PELUNASAN",
        planLabel: "Paket Pro (12 Bulan) (Pelunasan)",
        amount: 1_000_000,
        paymentMethod: "QRIS Dinamis",
        provider: "QRIS_DYNAMIC",
        status: "PAID",
        paidAt: baseDate,
        createdAt: baseDate,
      },
      {
        id: "p-dp",
        merchantOrderId: "ORD-DP-1",
        reference: "ORD-DP-1",
        planLabel: "Paket Pro (12 Bulan) (DP)",
        amount: 1_000_000,
        paymentMethod: "QRIS Dinamis",
        provider: "QRIS_DYNAMIC",
        status: "DP",
        paidAt: baseDate,
        createdAt: baseDate,
      },
    ]);

    assert.equal(summary.totalAmount, 2_000_000);
    assert.equal(summary.paidAmount, 2_000_000);
    assert.equal(summary.remainingAmount, 0);
    assert.equal(summary.paymentStatus, "paid");
    assert.equal(summary.payments.length, 2);
    assert.equal(summary.payments[0].status, "LUNAS");
    assert.equal(summary.payments[1].status, "DP");
  });
});
