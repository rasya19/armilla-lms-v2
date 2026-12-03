import { Router, type Request } from "express";
import { prisma } from "./db.js";
import { normalizeTenantPlan, type TenantPlan } from "./plan-utils.js";
import { ANNUAL_PLAN_PRICES } from "./notification-payment.js";
import { cleanText } from "./school-modules-shared.js";
import { isTrialPlan, TRIAL_DURATION_DAYS } from "./trial-utils.js";
import { tenantSubscriptionStatusKey } from "./internal-provision.js";

export type MasterSubscriptionStatus = "trial" | "active" | "expired";
export type MasterPaymentStatus = "unpaid" | "partial" | "paid";

export interface MasterBillingInvoice {
  id: string;
  number: string;
  title: string;
  issued_at: string;
  due_at: string | null;
  total_amount: number;
  paid_amount: number;
  remaining_amount: number;
  payment_status: MasterPaymentStatus;
}

export interface MasterBillingPayment {
  id: string;
  date: string;
  title: string;
  amount: number;
  status: "DP" | "LUNAS" | string;
  method: string;
  reference: string;
}

export interface MasterBillingBank {
  bank_name: string;
  account_number: string;
  account_holder: string;
  branch: string;
  type: string;
}

export interface MasterBillingData {
  school: {
    id: string;
    npsn: string;
    name: string;
    subdomain: string;
    app_type: string;
    package: string;
  };
  subscription: {
    status: MasterSubscriptionStatus;
    expires_at: string | null;
    days_remaining: number | null;
    is_expiring_soon: boolean;
  };
  billing: {
    total_amount: number;
    paid_amount: number;
    remaining_amount: number;
    payment_status: MasterPaymentStatus;
    invoices: MasterBillingInvoice[];
    payments: MasterBillingPayment[];
  };
  banks: MasterBillingBank[];
  generated_at: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const MASTER_FETCH_TIMEOUT_MS = 8_000;

function resolveMasterAdminBaseUrl(): string | null {
  const candidates = [process.env.MASTER_ADMIN_URL, process.env.MASTER_ADMIN_REGISTRATION_URL];
  for (const raw of candidates) {
    if (!raw?.trim()) continue;
    try {
      const parsed = new URL(raw.trim());
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        return parsed.origin;
      }
    } catch {
      // ignore invalid URL
    }
  }
  return null;
}

function asNonNegativeNumber(value: unknown, fallback = 0): number {
  const num = typeof value === "number" ? value : Number(value);
  return Number.isFinite(num) && num >= 0 ? num : fallback;
}

function normalizeMasterSubStatus(raw: unknown): MasterSubscriptionStatus {
  const s = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (s === "trial" || s === "active" || s === "expired") return s;
  if (s === "suspended") return "expired";
  return "active";
}

function normalizeMasterPayStatus(raw: unknown, total: number, paid: number): MasterPaymentStatus {
  const s = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (s === "unpaid" || s === "partial" || s === "paid") return s;
  if (paid <= 0) return "unpaid";
  if (total > 0 && paid < total) return "partial";
  return "paid";
}

function sanitizeMasterResponseData(raw: unknown): MasterBillingData | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const data = (obj.data && typeof obj.data === "object" ? obj.data : obj) as Record<string, unknown>;
  const school = data.school as Record<string, unknown> | undefined;
  const subscription = data.subscription as Record<string, unknown> | undefined;
  const billing = data.billing as Record<string, unknown> | undefined;

  if (!school || !subscription || !billing) return null;

  const totalAmount = asNonNegativeNumber(billing.total_amount);
  const paidAmount = asNonNegativeNumber(billing.paid_amount);
  const remainingAmount =
    billing.remaining_amount !== undefined
      ? asNonNegativeNumber(billing.remaining_amount)
      : Math.max(0, totalAmount - paidAmount);

  const rawInvoices = Array.isArray(billing.invoices) ? billing.invoices : [];
  const invoices: MasterBillingInvoice[] = rawInvoices
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((inv, idx) => {
      const invTotal = asNonNegativeNumber(inv.total_amount, totalAmount);
      const invPaid = asNonNegativeNumber(inv.paid_amount, paidAmount);
      const invRem =
        inv.remaining_amount !== undefined
          ? asNonNegativeNumber(inv.remaining_amount)
          : Math.max(0, invTotal - invPaid);
      return {
        id: cleanText(inv.id, 100) || `inv-${idx + 1}`,
        number: cleanText(inv.number, 100) || `INV-${idx + 1}`,
        title: cleanText(inv.title, 200) || "Tagihan Langganan SIPUT PKBM",
        issued_at: cleanText(inv.issued_at, 60) || new Date().toISOString(),
        due_at: cleanText(inv.due_at, 60) || null,
        total_amount: invTotal,
        paid_amount: invPaid,
        remaining_amount: invRem,
        payment_status: normalizeMasterPayStatus(inv.payment_status, invTotal, invPaid),
      };
    });

  const rawPayments = Array.isArray(billing.payments) ? billing.payments : [];
  const payments: MasterBillingPayment[] = rawPayments
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((pay, idx) => ({
      id: cleanText(pay.id, 100) || `pay-${idx + 1}`,
      date: cleanText(pay.date, 40) || new Date().toISOString().slice(0, 10),
      title: cleanText(pay.title, 200) || "Pembayaran Langganan",
      amount: asNonNegativeNumber(pay.amount),
      status: cleanText(pay.status, 30) || "LUNAS",
      method: cleanText(pay.method, 80) || "Transfer Bank",
      reference: cleanText(pay.reference, 120) || "-",
    }));

  const rawBanks = Array.isArray(data.banks) ? data.banks : [];
  const banks: MasterBillingBank[] = rawBanks
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((b) => ({
      bank_name: cleanText(b.bank_name ?? b.bankName, 80),
      account_number: cleanText(b.account_number ?? b.accountNumber, 60),
      account_holder: cleanText(b.account_holder ?? b.accountHolder, 120),
      branch: cleanText(b.branch, 80) || "Pusat",
      type: cleanText(b.type, 60) || "Transfer Manual",
    }))
    .filter((b) => Boolean(b.bank_name && b.account_number && b.account_holder));

  const expiresAt = cleanText(subscription.expires_at, 60) || null;
  const daysRemaining =
    typeof subscription.days_remaining === "number" && Number.isFinite(subscription.days_remaining)
      ? Math.max(0, Math.round(subscription.days_remaining))
      : null;

  return {
    school: {
      id: cleanText(school.id, 100) || "",
      npsn: cleanText(school.npsn, 40) || "",
      name: cleanText(school.name, 160) || "Lembaga Pendidikan",
      subdomain: cleanText(school.subdomain, 100) || "",
      app_type: cleanText(school.app_type, 40) || "LMS",
      package: cleanText(school.package, 120) || "Paket Pro",
    },
    subscription: {
      status: normalizeMasterSubStatus(subscription.status),
      expires_at: expiresAt,
      days_remaining: daysRemaining,
      is_expiring_soon: Boolean(subscription.is_expiring_soon),
    },
    billing: {
      total_amount: totalAmount,
      paid_amount: paidAmount,
      remaining_amount: remainingAmount,
      payment_status: normalizeMasterPayStatus(billing.payment_status, totalAmount, paidAmount),
      invoices,
      payments,
    },
    banks,
    generated_at: cleanText(data.generated_at, 60) || new Date().toISOString(),
  };
}

async function readLocalFallbackBanks(): Promise<MasterBillingBank[]> {
  try {
    const setting = await prisma.platformSetting.findUnique({
      where: { key: "platform_bank_accounts" },
      select: { value: true },
    });
    if (!setting?.value) return [];
    const parsed = JSON.parse(setting.value);
    const arr = Array.isArray(parsed) ? parsed : [];
    return arr
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object" && (item as Record<string, unknown>).isActive !== false))
      .map((b) => ({
        bank_name: cleanText(b.bank_name ?? b.bankName, 80),
        account_number: cleanText(b.account_number ?? b.accountNumber, 60),
        account_holder: cleanText(b.account_holder ?? b.accountHolder, 120),
        branch: cleanText(b.branch, 80) || "Pusat",
        type: cleanText(b.type, 60) || "Transfer Manual",
      }))
      .filter((b) => Boolean(b.bank_name && b.account_number && b.account_holder));
  } catch {
    return [];
  }
}

export interface LocalBillingPaymentRow {
  id: string;
  merchantOrderId: string;
  reference: string | null;
  planLabel: string;
  amount: number;
  paymentMethod: string | null;
  provider: string;
  status: string;
  paidAt: Date | null;
  createdAt: Date;
}

export function summarizeLocalBillingPayments(
  planAmount: number,
  schoolName: string,
  rows: LocalBillingPaymentRow[],
): {
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  paymentStatus: MasterPaymentStatus;
  payments: MasterBillingPayment[];
  latestConfirmed: LocalBillingPaymentRow | undefined;
} {
  const seenRefs = new Set<string>();
  const confirmedRows: LocalBillingPaymentRow[] = [];

  for (const row of rows) {
    const upper = row.status.trim().toUpperCase();
    if (upper !== "PAID" && upper !== "LUNAS" && upper !== "DP") continue;
    const key = (row.reference || row.merchantOrderId || row.id).trim().toLowerCase();
    if (seenRefs.has(key)) continue;
    seenRefs.add(key);
    confirmedRows.push(row);
  }

  const rawPaid = confirmedRows.reduce((sum, row) => sum + Math.max(0, Math.round(row.amount)), 0);
  const totalAmount = Math.max(Math.round(planAmount), rawPaid);
  const paidAmount = Math.min(totalAmount, rawPaid);
  const remainingAmount = Math.max(0, totalAmount - paidAmount);
  const paymentStatus: MasterPaymentStatus =
    paidAmount <= 0 ? "unpaid" : remainingAmount > 0 ? "partial" : "paid";

  const payments: MasterBillingPayment[] = confirmedRows.map((row) => ({
    id: row.id,
    date: (row.paidAt ?? row.createdAt).toISOString().slice(0, 10),
    title: `${row.planLabel} — ${schoolName}`,
    amount: Math.max(0, Math.round(row.amount)),
    status: row.status.trim().toUpperCase() === "DP" ? "DP" : "LUNAS",
    method: row.paymentMethod || row.provider.toUpperCase(),
    reference: row.reference || row.merchantOrderId,
  }));

  return {
    totalAmount,
    paidAmount,
    remainingAmount,
    paymentStatus,
    payments,
    latestConfirmed: confirmedRows[0],
  };
}

async function buildLocalFallbackBillingData(sekolahId: string): Promise<MasterBillingData | null> {
  const [school, localPayments, localBanks, subStatusSetting] = await Promise.all([
    prisma.sekolah.findUnique({
      where: { id: sekolahId },
      select: {
        id: true,
        nama: true,
        npsn: true,
        slug: true,
        plan: true,
        status: true,
        expiresAt: true,
      },
    }),
    prisma.pembayaranLangganan.findMany({
      where: { sekolahId },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: {
        id: true,
        merchantOrderId: true,
        reference: true,
        planLabel: true,
        amount: true,
        paymentMethod: true,
        provider: true,
        status: true,
        paidAt: true,
        createdAt: true,
      },
    }),
    readLocalFallbackBanks(),
    prisma.platformSetting
      .findUnique({
        where: { key: tenantSubscriptionStatusKey(sekolahId) },
        select: { value: true },
      })
      .catch(() => null),
  ]);

  if (!school) return null;

  const planSlug: TenantPlan = normalizeTenantPlan(school.plan);
  const planPricing = ANNUAL_PLAN_PRICES[planSlug];
  const now = Date.now();
  const expiresMs = school.expiresAt ? school.expiresAt.getTime() : null;
  const daysRemaining =
    expiresMs !== null ? Math.max(0, Math.ceil((expiresMs - now) / DAY_MS)) : null;

  const explicitSubStatus = (subStatusSetting?.value ?? "").trim().toUpperCase();
  let subStatus: MasterSubscriptionStatus = "active";
  if (
    school.status !== "ACTIVE" ||
    explicitSubStatus === "SUSPENDED" ||
    explicitSubStatus === "EXPIRED" ||
    (expiresMs !== null && expiresMs <= now)
  ) {
    subStatus = "expired";
  } else if (
    explicitSubStatus === "TRIAL" ||
    isTrialPlan(school.plan) ||
    (explicitSubStatus !== "ACTIVE" &&
      daysRemaining !== null &&
      daysRemaining <= Math.max(TRIAL_DURATION_DAYS, 14) + 1)
  ) {
    subStatus = "trial";
  }

  const summary = summarizeLocalBillingPayments(planPricing.amount, school.nama, localPayments);
  const latestAny = localPayments[0];
  const { totalAmount, paidAmount: effectivePaid, remainingAmount, paymentStatus, payments, latestConfirmed } = summary;

  const invoices: MasterBillingInvoice[] = latestAny
    ? [
        {
          id: latestAny.id,
          number: latestAny.merchantOrderId,
          title: `Tagihan Langganan ${latestAny.planLabel} — ${school.nama}`,
          issued_at: latestAny.createdAt.toISOString(),
          due_at: school.expiresAt ? school.expiresAt.toISOString().slice(0, 10) : null,
          total_amount: totalAmount,
          paid_amount: effectivePaid,
          remaining_amount: remainingAmount,
          payment_status: paymentStatus,
        },
      ]
    : [];

  return {
    school: {
      id: school.id,
      npsn: school.npsn ?? "",
      name: school.nama,
      subdomain: school.slug,
      app_type: "LMS",
      package: latestConfirmed?.planLabel ?? planPricing.label,
    },
    subscription: {
      status: subStatus,
      expires_at: school.expiresAt ? school.expiresAt.toISOString().slice(0, 10) : null,
      days_remaining: daysRemaining,
      is_expiring_soon: daysRemaining !== null && daysRemaining <= 14,
    },
    billing: {
      total_amount: totalAmount,
      paid_amount: effectivePaid,
      remaining_amount: remainingAmount,
      payment_status: paymentStatus,
      invoices,
      payments,
    },
    banks: localBanks,
    generated_at: new Date().toISOString(),
  };
}

export interface MasterPaymentSyncInput {
  orderId: string;
  reference?: string | null;
  npsn?: string | null;
  subdomain?: string | null;
  schoolName?: string | null;
  amount: number;
  totalAmount?: number | null;
  paidAt?: string | Date | null;
  method?: string | null;
  provider?: string | null;
  merchantName?: string | null;
  nmid?: string | null;
  plan?: string | null;
  planLabel?: string | null;
  status: "PENDING" | "DP" | "LUNAS";
  expiresAt?: string | Date | null;
}

export interface MasterPaymentSyncResult {
  synced: boolean;
  skipped?: boolean;
  statusCode?: number;
  idempotent?: boolean;
  created?: boolean;
  updated?: boolean;
  transactionId?: string | null;
  error?: string;
}

function resolveMasterAdminApiKey(): string {
  return (
    process.env.RASYATECH_MASTER_API_KEY?.trim() ||
    process.env.MASTER_PROVISION_SECRET?.trim() ||
    process.env.MASTER_ADMIN_REGISTRATION_TOKEN?.trim() ||
    ""
  );
}

/**
 * Mengirim transaksi pembayaran (`PENDING` antrean QRIS Dinamis, maupun `DP`/`LUNAS`
 * terkonfirmasi dari gateway) secara idempotent ke Rasyatech Master Admin
 * (`POST /api/ecosystem/payments`).
 */
export async function syncPaymentToMasterAdmin(
  input: MasterPaymentSyncInput,
  fetchImpl: typeof fetch = fetch,
): Promise<MasterPaymentSyncResult> {
  const masterBaseUrl = resolveMasterAdminBaseUrl();
  const apiKey = resolveMasterAdminApiKey();
  if (!masterBaseUrl || !apiKey) {
    return {
      synced: false,
      skipped: true,
      error: "MASTER_ADMIN_URL atau RASYATECH_MASTER_API_KEY belum dikonfigurasi.",
    };
  }

  const orderId = cleanText(input.orderId, 120);
  if (!orderId) {
    return { synced: false, skipped: true, error: "orderId kosong." };
  }

  const amount = Math.round(Number(input.amount));
  if (!Number.isFinite(amount) || amount <= 0) {
    return { synced: false, skipped: true, error: "Nominal pembayaran tidak valid." };
  }

  const paidDate =
    input.paidAt instanceof Date
      ? input.paidAt
      : typeof input.paidAt === "string" && input.paidAt.trim()
        ? new Date(input.paidAt)
        : new Date();
  const safePaidDate = Number.isNaN(paidDate.getTime()) ? new Date() : paidDate;
  const paidAtIso = safePaidDate.toISOString();
  const dateIso = paidAtIso.slice(0, 10);

  const expiresIso =
    input.expiresAt instanceof Date
      ? input.expiresAt.toISOString()
      : typeof input.expiresAt === "string" && input.expiresAt.trim()
        ? input.expiresAt.trim()
        : undefined;

  const provider = cleanText(input.provider, 60).toUpperCase() || "QRIS_DYNAMIC";
  const method =
    cleanText(input.method, 80) ||
    (provider === "QRIS_DYNAMIC"
      ? "QRIS Dinamis"
      : provider === "DUITKU"
        ? "Duitku"
        : provider === "MIDTRANS"
          ? "Midtrans"
          : "Transfer Bank");

  const payload = {
    orderId,
    reference: cleanText(input.reference, 120) || orderId,
    npsn: cleanText(input.npsn, 40) || undefined,
    subdomain: cleanText(input.subdomain, 100) || undefined,
    schoolName: cleanText(input.schoolName, 160) || undefined,
    product: "lms",
    amount,
    ...(input.totalAmount && Number.isFinite(input.totalAmount) && input.totalAmount > 0
      ? { totalAmount: Math.round(input.totalAmount) }
      : {}),
    date: dateIso,
    paidAt: paidAtIso,
    method,
    provider,
    ...(cleanText(input.merchantName, 120) ? { merchantName: cleanText(input.merchantName, 120) } : {}),
    ...(cleanText(input.nmid, 60) ? { nmid: cleanText(input.nmid, 60) } : {}),
    plan: cleanText(input.plan, 40) || undefined,
    planLabel: cleanText(input.planLabel, 120) || undefined,
    status: input.status,
    ...(expiresIso ? { expiresAt: expiresIso } : {}),
  };

  try {
    const endpoint = `${masterBaseUrl}/api/ecosystem/payments`;
    const response = await fetchImpl(endpoint, {
      method: "POST",
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: `Bearer ${apiKey}`,
        "X-Rasyatech-Master-Key": apiKey,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(MASTER_FETCH_TIMEOUT_MS),
    });

    const body = (await response.json().catch(() => null)) as {
      success?: boolean;
      idempotent?: boolean;
      created?: boolean;
      updated?: boolean;
      transaction?: { id?: string };
      error?: string;
    } | null;

    if (!response.ok || body?.success === false) {
      const errMsg = body?.error || `HTTP ${response.status}`;
      console.warn(`[MasterPaymentSync] Gagal sinkronisasi ${orderId} (${input.status}): ${errMsg}`);
      return { synced: false, statusCode: response.status, error: errMsg };
    }

    return {
      synced: true,
      statusCode: response.status,
      idempotent: Boolean(body?.idempotent),
      created: Boolean(body?.created),
      updated: Boolean(body?.updated),
      transactionId: body?.transaction?.id ?? null,
    };
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : "UnknownError";
    console.warn(`[MasterPaymentSync] Koneksi ke Master Admin gagal untuk ${orderId}: ${errMsg}`);
    return { synced: false, error: errMsg };
  }
}

export function masterBillingProxyRoutes(
  getAdminSchoolId: (req: Request) => Promise<{ sekolahId: string; adminNama: string; adminEmail: string | null } | null>,
) {
  const router = Router();

  // GET /api/billing/status — Server-side proxy to Rasyatech Master Admin with safe local fallback
  router.get("/status", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const ctx = await getAdminSchoolId(req);
      if (!ctx?.sekolahId) {
        return res.status(401).json({ success: false, error: "Sesi admin sekolah tidak valid." });
      }

      const school = await prisma.sekolah.findUnique({
        where: { id: ctx.sekolahId },
        select: { id: true, npsn: true, nama: true, slug: true },
      });
      if (!school) {
        return res.status(404).json({ success: false, error: "Sekolah tidak ditemukan." });
      }

      const masterBaseUrl = resolveMasterAdminBaseUrl();
      const apiKey = process.env.RASYATECH_MASTER_API_KEY?.trim() || "";

      if (masterBaseUrl && apiKey && school.npsn?.trim()) {
        try {
          const endpoint = `${masterBaseUrl}/api/school-status?npsn=${encodeURIComponent(school.npsn.trim())}`;
          const upstream = await fetch(endpoint, {
            method: "GET",
            cache: "no-store",
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${apiKey}`,
            },
            signal: AbortSignal.timeout(MASTER_FETCH_TIMEOUT_MS),
          });

          if (upstream.ok) {
            const payload = await upstream.json().catch(() => null);
            const sanitized = sanitizeMasterResponseData(payload);
            if (sanitized) {
              return res.json({
                success: true,
                source: "master_admin",
                data: sanitized,
              });
            }
          } else {
            console.warn(`Master Admin /api/school-status mengembalikan HTTP ${upstream.status} untuk NPSN ${school.npsn}.`);
          }
        } catch (upstreamError) {
          console.warn(
            "Sinkronisasi Master Admin /api/school-status gagal, beralih ke fallback lokal:",
            upstreamError instanceof Error ? upstreamError.message : "UnknownError",
          );
        }
      }

      const fallbackData = await buildLocalFallbackBillingData(ctx.sekolahId);
      if (!fallbackData) {
        return res.status(404).json({ success: false, error: "Data tagihan sekolah tidak ditemukan." });
      }

      return res.json({
        success: true,
        source: "fallback",
        data: fallbackData,
      });
    } catch (error) {
      console.error("Gagal memuat GET /api/billing/status:", error);
      return res.status(503).json({ success: false, error: "Status tagihan belum tersedia." });
    }
  });

  return router;
}
