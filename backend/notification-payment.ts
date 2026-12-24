import { createHash, timingSafeEqual } from "crypto";
import { Router, type Request } from "express";
import { prisma } from "./db.js";
import { cleanText } from "./school-modules-shared.js";
import { normalizeTenantPlan, type TenantPlan } from "./plan-utils.js";
import {
  buildSubscriptionOrderId,
  cancelPendingSubscriptionInvoice,
  createDuitkuInvoice,
  getDuitkuConfig,
  resolveTenantReturnUrl,
  settleSubscriptionPayment,
} from "./duitku-payment.js";
import { generateDynamicQris, resolveServerStaticQrisPayload } from "./qris-dynamic.js";
import { syncPaymentToMasterAdmin } from "./master-billing-sync.js";
import { tenantSubscriptionStatusKey } from "./internal-provision.js";

export const ANNUAL_PLAN_PRICES: Record<TenantPlan, { label: string; amount: number; days: number }> = {
  basic: { label: "Paket Basic (12 Bulan)", amount: 1_650_000, days: 365 },
  reguler: { label: "Paket Reguler (12 Bulan)", amount: 1_925_000, days: 365 },
  pro: { label: "Paket Pro (12 Bulan)", amount: 2_200_000, days: 365 },
};

export interface PublicBankAccount {
  id: string;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  branch: string;
  type: string;
}

const BANK_CACHE_TTL_MS = 5 * 60 * 1000;
let cachedMasterBanks: { fetchedAt: number; items: PublicBankAccount[] } | null = null;

function resolveMasterAdminOrigin(): string | null {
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

function sanitizeBankList(raw: unknown): PublicBankAccount[] {
  const arr = Array.isArray(raw)
    ? raw
    : raw && typeof raw === "object" && Array.isArray((raw as { banks?: unknown }).banks)
      ? (raw as { banks: unknown[] }).banks
      : [];
  const results: PublicBankAccount[] = [];
  for (const entry of arr) {
    if (!entry || typeof entry !== "object") continue;
    const row = entry as Record<string, unknown>;
    if (row.isActive === false) continue;
    const bankName = cleanText(row.bankName, 80);
    const accountNumber = cleanText(row.accountNumber, 60);
    const accountHolder = cleanText(row.accountHolder, 120);
    if (!bankName || !accountNumber || !accountHolder) continue;
    results.push({
      id: cleanText(row.id, 60) || `${bankName}-${accountNumber}`,
      bankName,
      accountNumber,
      accountHolder,
      branch: cleanText(row.branch, 80) || "Pusat",
      type: cleanText(row.type, 60) || "Transfer Manual",
    });
  }
  return results;
}

async function fetchActiveMasterBankAccounts(): Promise<PublicBankAccount[]> {
  if (cachedMasterBanks && Date.now() - cachedMasterBanks.fetchedAt < BANK_CACHE_TTL_MS) {
    return cachedMasterBanks.items;
  }

  const origin = resolveMasterAdminOrigin();
  if (origin) {
    try {
      const response = await fetch(`${origin}/api/public/banks`, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(3_500),
      });
      if (response.ok) {
        const payload = await response.json().catch(() => null);
        const parsed = sanitizeBankList(payload);
        cachedMasterBanks = { fetchedAt: Date.now(), items: parsed };
        return parsed;
      }
    } catch (error) {
      console.warn(
        "Gagal menarik rekening bank dari Master Admin:",
        error instanceof Error ? error.message : "UnknownError",
      );
    }
  }

  // Fallback to local PlatformSetting if configured
  try {
    const setting = await prisma.platformSetting.findUnique({
      where: { key: "platform_bank_accounts" },
      select: { value: true },
    });
    if (setting?.value) {
      const parsed = sanitizeBankList(JSON.parse(setting.value));
      if (parsed.length > 0) {
        cachedMasterBanks = { fetchedAt: Date.now(), items: parsed };
        return parsed;
      }
    }
  } catch {
    // ignore malformed local fallback
  }

  return cachedMasterBanks?.items ?? [];
}

export function normalizeIndonesianPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = raw.replace(/[^0-9]/g, "");
  if (digits.length < 9 || digits.length > 16) return null;
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  if (digits.startsWith("8")) return `62${digits}`;
  return digits;
}

const DEFAULT_FONNTE_API_URL = "https://api.fonnte.com/send";

export function resolveWhatsAppGatewayConfig(): { url: string; token: string } | null {
  const customUrl = process.env.WA_GATEWAY_URL?.trim();
  const customToken = process.env.WA_GATEWAY_TOKEN?.trim();
  const fonnteToken = process.env.FONNTE_TOKEN?.trim();

  if (customUrl && customToken) {
    return { url: customUrl, token: customToken };
  }
  if (fonnteToken) {
    return { url: customUrl || DEFAULT_FONNTE_API_URL, token: fonnteToken };
  }
  if (customToken) {
    return { url: DEFAULT_FONNTE_API_URL, token: customToken };
  }
  return null;
}

/**
 * Sends a WhatsApp notification via configured Indonesian WA Gateway (Fonnte / Wablas / generic webhook).
 * Supports WA_GATEWAY_URL + WA_GATEWAY_TOKEN as well as FONNTE_TOKEN (auto-defaulting to https://api.fonnte.com/send).
 * Fails gracefully if gateway is not configured or rejects delivery.
 */
export async function sendWhatsAppNotification(phone: string | null | undefined, message: string): Promise<boolean> {
  const config = resolveWhatsAppGatewayConfig();
  const target = normalizeIndonesianPhone(phone);
  if (!config || !target || !message.trim()) {
    return false;
  }
  try {
    const response = await fetch(config.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: config.token,
      },
      body: JSON.stringify({
        target,
        phone: target,
        message: message.trim(),
        countryCode: "62",
      }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) {
      return false;
    }
    const payload = (await response.json().catch(() => null)) as { status?: unknown; reason?: unknown } | null;
    if (payload && payload.status === false) {
      console.warn(
        "WhatsApp Gateway menolak pesan:",
        typeof payload.reason === "string" ? payload.reason : "status=false",
      );
      return false;
    }
    return true;
  } catch (error) {
    console.warn("Notifikasi WhatsApp dilewati:", error instanceof Error ? error.message : "UnknownError");
    return false;
  }
}

export function verifyMidtransSignature(input: {
  orderId: string;
  statusCode: string;
  grossAmount: string;
  signatureKey: string;
  serverKey: string;
}): boolean {
  if (!input.orderId || !input.statusCode || !input.grossAmount || !input.signatureKey || !input.serverKey) {
    return false;
  }
  const expected = createHash("sha512")
    .update(`${input.orderId}${input.statusCode}${input.grossAmount}${input.serverKey}`)
    .digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(input.signatureKey.trim().toLowerCase(), "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

export function parseSubscriptionOrderId(orderId: string): { slug: string; plan: TenantPlan } | null {
  // Format: SUB-<slug>-<plan>-<hex>
  const match = orderId.trim().match(/^SUB-([a-z0-9-]+)-(basic|reguler|pro)-[a-f0-9]{6,12}$/i);
  if (!match) return null;
  return { slug: match[1].toLowerCase(), plan: normalizeTenantPlan(match[2]) };
}

export function subscriptionBillingRoutes(
  getAdminSchoolId: (req: Request) => Promise<{ sekolahId: string; adminNama: string; adminEmail: string | null } | null>,
) {
  const router = Router();

  router.get("/status", async (req, res) => {
    try {
      const ctx = await getAdminSchoolId(req);
      if (!ctx) return res.status(401).json({ error: "Sesi admin sekolah tidak valid." });

      const [school, recentPayments, bankAccounts, staticQrisPayload, subStatusSetting] = await Promise.all([
        prisma.sekolah.findUnique({
          where: { id: ctx.sekolahId },
          select: { id: true, nama: true, npsn: true, slug: true, plan: true, status: true, expiresAt: true, adminPhone: true },
        }),
        prisma.pembayaranLangganan.findMany({
          where: { sekolahId: ctx.sekolahId },
          orderBy: { createdAt: "desc" },
          take: 10,
          select: {
            id: true,
            merchantOrderId: true,
            reference: true,
            provider: true,
            environment: true,
            plan: true,
            planLabel: true,
            amount: true,
            paymentMethod: true,
            paymentUrl: true,
            status: true,
            paidAt: true,
            createdAt: true,
          },
        }),
        fetchActiveMasterBankAccounts(),
        resolveServerStaticQrisPayload(),
        prisma.platformSetting.findUnique({
          where: { key: tenantSubscriptionStatusKey(ctx.sekolahId) },
          select: { value: true },
        }),
      ]);
      if (!school) return res.status(404).json({ error: "Sekolah tidak ditemukan." });

      const storedSubStatus = (subStatusSetting?.value || "").trim().toUpperCase();
      const effectiveSchoolStatus =
        school.status === "ACTIVE" && storedSubStatus === "TRIAL"
          ? "TRIAL"
          : school.status;

      const now = Date.now();
      const daysRemaining = school.expiresAt
        ? Math.max(0, Math.ceil((school.expiresAt.getTime() - now) / (24 * 60 * 60 * 1000)))
        : null;

      const duitku = getDuitkuConfig();
      const midtransReady = Boolean(process.env.MIDTRANS_SERVER_KEY?.trim());
      const qrisDynamicReady = Boolean(staticQrisPayload);
      const paymentProvider = duitku.configured ? "duitku" : midtransReady ? "midtrans" : qrisDynamicReady ? "qris_dynamic" : "manual";

      return res.json({
        sekolah: {
          ...school,
          status: effectiveSchoolStatus,
          plan: normalizeTenantPlan(school.plan),
          expiresAt: school.expiresAt ? school.expiresAt.toISOString() : null,
          daysRemaining,
        },
        paymentGatewayReady: duitku.configured || midtransReady,
        qrisDynamicReady,
        qrisMerchantNmid: process.env.QRIS_MERCHANT_NMID?.trim() || "ID1026653981021",
        paymentProvider,
        duitkuEnv: duitku.configured ? duitku.environment : null,
        duitkuMerchantCode: duitku.configured ? duitku.merchantCode : null,
        whatsappReady: resolveWhatsAppGatewayConfig() !== null,
        plans: ANNUAL_PLAN_PRICES,
        bankAccounts,
        riwayatPembayaran: recentPayments.map((item) => ({
          ...item,
          plan: normalizeTenantPlan(item.plan),
          paidAt: item.paidAt ? item.paidAt.toISOString() : null,
          createdAt: item.createdAt.toISOString(),
        })),
      });
    } catch (error) {
      console.error("Gagal memuat status langganan:", error);
      return res.status(503).json({ error: "Status langganan belum tersedia." });
    }
  });

  router.post("/checkout", async (req, res) => {
    try {
      const ctx = await getAdminSchoolId(req);
      if (!ctx) return res.status(401).json({ error: "Sesi admin sekolah tidak valid." });

      const requestedPlan = normalizeTenantPlan(cleanText(req.body?.plan, 30) || "pro");
      const pricing = ANNUAL_PLAN_PRICES[requestedPlan];
      const school = await prisma.sekolah.findUnique({
        where: { id: ctx.sekolahId },
        select: { id: true, nama: true, npsn: true, slug: true, adminPhone: true },
      });
      if (!school) return res.status(404).json({ error: "Sekolah tidak ditemukan." });

      const orderId = buildSubscriptionOrderId(school.slug, requestedPlan);
      const duitku = getDuitkuConfig();
      const midtransKey = process.env.MIDTRANS_SERVER_KEY?.trim();
      const isProdMidtrans = process.env.MIDTRANS_IS_PRODUCTION === "true";

      const returnUrl = resolveTenantReturnUrl({
        slug: school.slug,
        orderId,
        requestOrigin: req.get("origin"),
        requestHost: req.get("host"),
        siteUrl: duitku.siteUrl,
      });
      const normalizedPhone = normalizeIndonesianPhone(school.adminPhone);
      const customerEmail = ctx.adminEmail || `admin@${school.slug}.pkbm.siput.id`;

      let paymentUrl: string | null = null;
      let snapToken: string | null = null;
      let reference: string | null = null;
      let provider: "DUITKU" | "MIDTRANS" | "MANUAL" = "MANUAL";
      let environment: "sandbox" | "production" = duitku.environment;
      let mode: "duitku" | "midtrans" | "manual-whatsapp" = "manual-whatsapp";
      let gatewayError: string | null = null;

      if (duitku.configured) {
        const invoiceRes = await createDuitkuInvoice({
          config: duitku,
          merchantOrderId: orderId,
          paymentAmount: pricing.amount,
          productDetails: `${pricing.label} - ${school.nama}`,
          customerVaName: ctx.adminNama || school.nama,
          email: customerEmail,
          phoneNumber: normalizedPhone,
          additionalParam: school.slug,
          merchantUserInfo: school.slug,
          returnUrl,
          expiryPeriodMinutes: 1440,
        });
        if (invoiceRes.ok && invoiceRes.paymentUrl) {
          paymentUrl = invoiceRes.paymentUrl;
          reference = invoiceRes.reference;
          provider = "DUITKU";
          environment = duitku.environment;
          mode = "duitku";
        } else {
          gatewayError = invoiceRes.error ?? "Gagal membuat invoice Duitku.";
          console.warn("Gagal membuat transaksi Duitku:", gatewayError);
        }
      } else if (midtransKey) {
        const snapBase = isProdMidtrans
          ? "https://app.midtrans.com/snap/v1/transactions"
          : "https://app.sandbox.midtrans.com/snap/v1/transactions";
        const authHeader = `Basic ${Buffer.from(`${midtransKey}:`).toString("base64")}`;
        try {
          const snapRes = await fetch(snapBase, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Accept: "application/json",
              Authorization: authHeader,
            },
            body: JSON.stringify({
              transaction_details: {
                order_id: orderId,
                gross_amount: pricing.amount,
              },
              item_details: [
                {
                  id: `lms-${requestedPlan}-12m`,
                  price: pricing.amount,
                  quantity: 1,
                  name: `${pricing.label} - ${school.nama}`.slice(0, 50),
                },
              ],
              customer_details: {
                first_name: ctx.adminNama.slice(0, 50),
                email: ctx.adminEmail || undefined,
                phone: normalizedPhone || undefined,
              },
            }),
            signal: AbortSignal.timeout(15_000),
          });
          if (snapRes.ok) {
            const snapJson = (await snapRes.json()) as { token?: string; redirect_url?: string };
            snapToken = snapJson.token ?? null;
            paymentUrl = snapJson.redirect_url ?? null;
            if (paymentUrl) {
              provider = "MIDTRANS";
              environment = isProdMidtrans ? "production" : "sandbox";
              mode = "midtrans";
            }
          }
        } catch (err) {
          console.warn("Gagal membuat transaksi Midtrans Snap:", err instanceof Error ? err.message : "UnknownError");
        }
      }

      const invoiceExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
      await prisma.pembayaranLangganan.create({
        data: {
          sekolahId: school.id,
          merchantOrderId: orderId,
          reference,
          provider,
          environment,
          plan: requestedPlan,
          planLabel: pricing.label,
          durationDays: pricing.days,
          amount: pricing.amount,
          paymentUrl,
          status: "PENDING",
          customerName: ctx.adminNama,
          customerEmail,
          customerPhone: normalizedPhone,
          returnUrl,
          callbackUrl: provider === "DUITKU" ? duitku.callbackUrl : null,
          expiresAt: invoiceExpiresAt,
        },
      });

      if (school.adminPhone) {
        void sendWhatsAppNotification(
          school.adminPhone,
          `Halo ${ctx.adminNama}, tagihan aktivasi ${pricing.label} untuk ${school.nama} (ID: ${orderId}) sebesar Rp ${pricing.amount.toLocaleString("id-ID")} telah dibuat.${paymentUrl ? `\n\nBayar via QRIS/VA di sini: ${paymentUrl}` : ""}`,
        );
      }

      return res.status(201).json({
        orderId,
        reference,
        plan: requestedPlan,
        planLabel: pricing.label,
        amount: pricing.amount,
        paymentUrl,
        snapToken,
        provider,
        environment,
        mode,
        ...(gatewayError ? { gatewayNote: gatewayError } : {}),
        message: paymentUrl
          ? mode === "duitku"
            ? "Tautan pembayaran Duitku (QRIS / Virtual Account / E-Wallet) berhasil dibuat."
            : "Tautan pembayaran QRIS / Virtual Account berhasil dibuat."
          : "Invoice dibuat. Lanjutkan konfirmasi cepat melalui WhatsApp untuk aktivasi instan.",
      });
    } catch (error) {
      console.error("Gagal membuat checkout langganan:", error);
      return res.status(503).json({ error: "Checkout langganan belum dapat diproses." });
    }
  });

  // POST /api/sekolah/langganan/qris-dinamis — Converts server-side static merchant QRIS into dynamic QRIS with exact nominal
  router.post("/qris-dinamis", async (req, res) => {
    try {
      const ctx = await getAdminSchoolId(req);
      if (!ctx) return res.status(401).json({ error: "Sesi admin sekolah tidak valid." });

      const staticPayload = await resolveServerStaticQrisPayload();
      if (!staticPayload) {
        return res.status(503).json({
          error:
            "QRIS statis merchant belum dikonfigurasi di server. Atur environment variable QRIS_STATIC_PAYLOAD terlebih dahulu.",
          code: "QRIS_NOT_CONFIGURED",
        });
      }

      const school = await prisma.sekolah.findUnique({
        where: { id: ctx.sekolahId },
        select: { id: true, nama: true, npsn: true, slug: true, adminPhone: true },
      });
      if (!school) return res.status(404).json({ error: "Sekolah tidak ditemukan." });

      const requestedOrderId = cleanText(req.body?.orderId, 120);
      const requestedPlan = normalizeTenantPlan(cleanText(req.body?.plan, 30) || "pro");
      const pricing = ANNUAL_PLAN_PRICES[requestedPlan];
      const rawPaymentType = cleanText(req.body?.paymentType, 20).toUpperCase();
      const paymentType: "FULL" | "DP" | "PELUNASAN" =
        rawPaymentType === "DP" ? "DP" : rawPaymentType === "PELUNASAN" ? "PELUNASAN" : "FULL";

      let orderId = requestedOrderId;
      let finalAmount = pricing.amount;
      let finalPlan: TenantPlan = requestedPlan;
      let finalPlanLabel = pricing.label;
      let expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
      let reused = false;

      if (requestedOrderId) {
        const existing = await prisma.pembayaranLangganan.findUnique({
          where: { merchantOrderId: requestedOrderId },
          select: {
            sekolahId: true,
            merchantOrderId: true,
            plan: true,
            planLabel: true,
            amount: true,
            status: true,
            expiresAt: true,
          },
        });
        if (existing && existing.sekolahId === school.id && existing.status.toUpperCase() === "PENDING") {
          orderId = existing.merchantOrderId;
          finalAmount = existing.amount;
          finalPlan = normalizeTenantPlan(existing.plan);
          finalPlanLabel = existing.planLabel;
          expiresAt = existing.expiresAt ?? expiresAt;
          reused = true;
        }
      }

      if (!reused) {
        const customAmountRaw = req.body?.amount !== undefined ? Number(req.body.amount) : Number.NaN;
        if (paymentType === "PELUNASAN") {
          const confirmedForPlan = await prisma.pembayaranLangganan.findMany({
            where: {
              sekolahId: school.id,
              plan: finalPlan,
              status: { in: ["DP", "PAID", "LUNAS"] },
            },
            select: { amount: true },
          });
          const confirmedPaidTotal = confirmedForPlan.reduce((sum, row) => sum + Math.max(0, row.amount), 0);
          const remainingBalance = Math.max(0, pricing.amount - confirmedPaidTotal);
          if (remainingBalance <= 0) {
            return res.status(409).json({
              error: "Tagihan paket ini sudah LUNAS dan tidak memerlukan pembayaran pelunasan lagi.",
            });
          }
          if (Number.isFinite(customAmountRaw) && customAmountRaw > 0) {
            const rounded = Math.round(customAmountRaw);
            if (rounded < 10_000 || rounded > remainingBalance) {
              return res.status(400).json({
                error: `Nominal pelunasan harus antara Rp 10.000 hingga sisa tagihan Rp ${remainingBalance.toLocaleString("id-ID")}.`,
              });
            }
            finalAmount = rounded;
          } else {
            finalAmount = remainingBalance;
          }
          finalPlanLabel = `${pricing.label} (Pelunasan)`;
        } else if (Number.isFinite(customAmountRaw) && customAmountRaw > 0) {
          const rounded = Math.round(customAmountRaw);
          if (rounded < 10_000 || rounded > pricing.amount) {
            return res.status(400).json({
              error: `Nominal pembayaran harus antara Rp 10.000 hingga Rp ${pricing.amount.toLocaleString("id-ID")}.`,
            });
          }
          finalAmount = rounded;
          if (finalAmount < pricing.amount) {
            finalPlanLabel = `${pricing.label} (DP)`;
          }
        } else if (paymentType === "DP") {
          finalAmount = Math.round(pricing.amount * 0.5);
          finalPlanLabel = `${pricing.label} (DP)`;
        }

        orderId = buildSubscriptionOrderId(school.slug, finalPlan);
        const normalizedPhone = normalizeIndonesianPhone(school.adminPhone);
        const customerEmail = ctx.adminEmail || `admin@${school.slug}.pkbm.siput.id`;

        await prisma.pembayaranLangganan.create({
          data: {
            sekolahId: school.id,
            merchantOrderId: orderId,
            reference: orderId,
            provider: "QRIS_DYNAMIC",
            environment: "production",
            plan: finalPlan,
            planLabel: finalPlanLabel,
            durationDays: pricing.days,
            amount: finalAmount,
            paymentMethod: "QRIS Dinamis",
            status: "PENDING",
            customerName: ctx.adminNama,
            customerEmail,
            customerPhone: normalizedPhone,
            expiresAt,
          },
        });
      }

      const dynamicQris = await generateDynamicQris(staticPayload, finalAmount);
      const resolvedMerchantName = dynamicQris.merchantName || "RASYATECH DIGITAL ZENITH";
      const resolvedNmid = dynamicQris.nmid || "ID1026653981021";

      // Daftarkan/sinkronkan tagihan PENDING QRIS Dinamis secara idempotent ke antrean Rasyatech Master Admin
      // agar konfirmasi DP/LUNAS dilakukan terpusat oleh admin Master Admin.
      const masterSync = await syncPaymentToMasterAdmin({
        orderId,
        reference: orderId,
        npsn: school.npsn,
        subdomain: school.slug,
        schoolName: school.nama,
        amount: dynamicQris.amount,
        totalAmount: ANNUAL_PLAN_PRICES[finalPlan].amount,
        paidAt: new Date().toISOString(),
        method: "QRIS Dinamis",
        provider: "QRIS_DYNAMIC",
        merchantName: resolvedMerchantName,
        nmid: resolvedNmid,
        plan: finalPlan,
        planLabel: finalPlanLabel,
        status: "PENDING",
      });

      return res.status(reused ? 200 : 201).json({
        orderId,
        reference: orderId,
        plan: finalPlan,
        planLabel: finalPlanLabel,
        paymentType:
          paymentType === "PELUNASAN" || finalPlanLabel.toLowerCase().includes("pelunasan")
            ? "PELUNASAN"
            : finalAmount < ANNUAL_PLAN_PRICES[finalPlan].amount
              ? "DP"
              : "FULL",
        amount: dynamicQris.amount,
        merchantName: resolvedMerchantName,
        merchantCity: dynamicQris.merchantCity,
        nmid: resolvedNmid,
        qrDataUrl: dynamicQris.qrDataUrl,
        qrisPayload: dynamicQris.payload,
        crc: dynamicQris.crc,
        expiresAt: expiresAt.toISOString(),
        reused,
        status: "PENDING",
        masterSync: {
          synced: masterSync.synced,
        },
        message: `QRIS Dinamis senilai Rp ${dynamicQris.amount.toLocaleString("id-ID")} siap dipindai. Status akan diperbarui otomatis setelah dikonfirmasi admin di Rasyatech Master Admin.`,
      });
    } catch (error) {
      console.error("Gagal membuat QRIS Dinamis:", error);
      const message = error instanceof Error ? error.message : "QRIS Dinamis belum dapat dibuat.";
      return res.status(422).json({ error: message });
    }
  });

  router.delete("/invoices/:orderId", async (req, res) => {
    try {
      const ctx = await getAdminSchoolId(req);
      if (!ctx) return res.status(401).json({ error: "Sesi admin sekolah tidak valid." });

      const orderId = cleanText(req.params.orderId, 80);
      if (!orderId) return res.status(400).json({ error: "Order ID tidak valid." });

      const outcome = await cancelPendingSubscriptionInvoice({
        sekolahId: ctx.sekolahId,
        orderId,
      });
      if (outcome.ok === false) {
        return res.status(outcome.httpStatus).json({ error: outcome.error });
      }

      return res.json({
        deleted: true,
        orderId: outcome.deletedOrderId,
        message: "Tagihan menunggu pembayaran berhasil dibatalkan.",
      });
    } catch (error) {
      console.error("Gagal membatalkan tagihan langganan:", error);
      return res.status(503).json({ error: "Tagihan belum dapat dibatalkan saat ini." });
    }
  });

  return router;
}

export function paymentWebhookRoutes() {
  const router = Router();

  router.post("/midtrans", async (req, res) => {
    const serverKey = process.env.MIDTRANS_SERVER_KEY?.trim();
    if (!serverKey) {
      return res.status(503).json({ error: "MIDTRANS_SERVER_KEY belum dikonfigurasi." });
    }
    const orderId = typeof req.body?.order_id === "string" ? req.body.order_id.trim() : "";
    const statusCode = typeof req.body?.status_code === "string" ? req.body.status_code.trim() : "";
    const grossAmount = typeof req.body?.gross_amount === "string" ? req.body.gross_amount.trim() : "";
    const signatureKey = typeof req.body?.signature_key === "string" ? req.body.signature_key.trim() : "";
    const txStatus = typeof req.body?.transaction_status === "string" ? req.body.transaction_status.trim().toLowerCase() : "";
    const fraudStatus = typeof req.body?.fraud_status === "string" ? req.body.fraud_status.trim().toLowerCase() : "accept";

    if (!verifyMidtransSignature({ orderId, statusCode, grossAmount, signatureKey, serverKey })) {
      return res.status(403).json({ error: "Tanda tangan webhook pembayaran tidak valid." });
    }

    const parsedOrder = parseSubscriptionOrderId(orderId);
    if (!parsedOrder) {
      return res.status(200).json({ ignored: true });
    }

    const isPaid = txStatus === "settlement" || (txStatus === "capture" && fraudStatus === "accept");
    if (!isPaid) {
      return res.status(200).json({ received: true, status: txStatus });
    }

    try {
      const existingPayment = await prisma.pembayaranLangganan.findUnique({
        where: { merchantOrderId: orderId },
        select: { id: true },
      });
      if (existingPayment) {
        const outcome = await settleSubscriptionPayment({
          merchantOrderId: orderId,
          resultCode: "00",
          amount: Number(grossAmount),
          paymentCode: typeof req.body?.payment_type === "string" ? req.body.payment_type : null,
          callbackPayload: { source: "midtrans-webhook", transaction_status: txStatus, fraud_status: fraudStatus },
          onActivated: ({ schoolName, adminPhone, plan, nextExpiry }) => {
            if (adminPhone) {
              void sendWhatsAppNotification(
                adminPhone,
                `Pembayaran diterima! Paket ${plan.toUpperCase()} untuk ${schoolName} kini aktif hingga ${nextExpiry.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}. Terima kasih!`,
              );
            }
          },
        });
        if (outcome.ok === false) {
          return res.status(outcome.httpStatus).json({ error: outcome.error });
        }
        return res.json({ activated: outcome.status === "PAID", ...outcome });
      }

      const school = await prisma.sekolah.findUnique({
        where: { slug: parsedOrder.slug },
        select: { id: true, nama: true, npsn: true, slug: true, expiresAt: true, adminPhone: true },
      });
      if (!school) {
        return res.status(404).json({ error: "Tenant sekolah tidak ditemukan." });
      }

      const now = new Date();
      const anchor = school.expiresAt && school.expiresAt > now ? school.expiresAt : now;
      const nextExpiry = new Date(anchor.getTime() + ANNUAL_PLAN_PRICES[parsedOrder.plan].days * 24 * 60 * 60 * 1000);

      await prisma.sekolah.update({
        where: { id: school.id },
        data: {
          plan: parsedOrder.plan,
          status: "ACTIVE",
          expiresAt: nextExpiry,
        },
      });

      const paidAmount = Number(grossAmount);
      const finalPaidAmount =
        Number.isFinite(paidAmount) && paidAmount > 0 ? Math.round(paidAmount) : ANNUAL_PLAN_PRICES[parsedOrder.plan].amount;

      void syncPaymentToMasterAdmin({
        orderId,
        reference: orderId,
        npsn: school.npsn,
        subdomain: school.slug,
        schoolName: school.nama,
        amount: finalPaidAmount,
        totalAmount: ANNUAL_PLAN_PRICES[parsedOrder.plan].amount,
        paidAt: now.toISOString(),
        method: typeof req.body?.payment_type === "string" && req.body.payment_type.trim() ? req.body.payment_type.trim() : "Midtrans",
        provider: "MIDTRANS",
        plan: parsedOrder.plan,
        planLabel: ANNUAL_PLAN_PRICES[parsedOrder.plan].label,
        status: "LUNAS",
        expiresAt: nextExpiry.toISOString(),
      });

      if (school.adminPhone) {
        void sendWhatsAppNotification(
          school.adminPhone,
          `Pembayaran diterima! Paket ${parsedOrder.plan.toUpperCase()} untuk ${school.nama} kini aktif hingga ${nextExpiry.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}. Terima kasih!`,
        );
      }

      return res.json({ activated: true, sekolahId: school.id, plan: parsedOrder.plan, expiresAt: nextExpiry.toISOString() });
    } catch (error) {
      console.error("Gagal memproses webhook pembayaran Midtrans:", error);
      return res.status(503).json({ error: "Webhook belum dapat diproses." });
    }
  });

  return router;
}

/**
 * Vercel Cron endpoint for automated Trial / Subscription expiry reminders (H-7, H-3, H-1) via WhatsApp.
 * Secured with Authorization: Bearer <CRON_SECRET> (fails closed if unset).
 */
export function trialReminderCronRoute() {
  const router = Router();

  const handler = async (req: Request, res: import("express").Response) => {
    const cronSecret = process.env.CRON_SECRET?.trim();
    if (!cronSecret || cronSecret.length < 16) {
      return res.status(503).json({ error: "CRON_SECRET belum dikonfigurasi." });
    }
    const authHeader = req.get("authorization") ?? "";
    const provided = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    const a = Buffer.from(cronSecret, "utf8");
    const b = Buffer.from(provided, "utf8");
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      return res.status(401).json({ error: "Token cron tidak valid." });
    }

    try {
      const now = new Date();
      const maxWindow = new Date(now.getTime() + 8 * 24 * 60 * 60 * 1000);
      const expiringSchools = await prisma.sekolah.findMany({
        where: {
          status: "ACTIVE",
          expiresAt: { gt: now, lte: maxWindow },
        },
        select: { id: true, nama: true, slug: true, expiresAt: true, adminPhone: true },
        take: 500,
      });

      const reminderDays = new Set([1, 3, 7]);
      let sent = 0;
      let skipped = 0;

      for (const school of expiringSchools) {
        if (!school.expiresAt || !school.adminPhone) {
          skipped += 1;
          continue;
        }
        const daysLeft = Math.ceil((school.expiresAt.getTime() - now.getTime()) / (24 * 60 * 60 * 1000));
        if (!reminderDays.has(daysLeft)) {
          skipped += 1;
          continue;
        }
        const endDateStr = school.expiresAt.toLocaleDateString("id-ID", {
          day: "numeric",
          month: "long",
          year: "numeric",
          timeZone: "Asia/Jakarta",
        });
        const ok = await sendWhatsAppNotification(
          school.adminPhone,
          `Pengingat Masa Aktif (${daysLeft} hari lagi): Masa uji coba / langganan ${school.nama} akan berakhir pada ${endDateStr}. Silakan masuk ke portal admin untuk memperpanjang paket via QRIS / Virtual Account agar layanan tetap aktif tanpa gangguan.`,
        );
        if (ok) sent += 1;
        else skipped += 1;
      }

      return res.json({ checked: expiringSchools.length, sent, skipped });
    } catch (error) {
      console.error("Gagal menjalankan cron pengingat masa aktif:", error);
      return res.status(503).json({ error: "Pengingat masa aktif belum dapat dijalankan." });
    }
  };

  router.get("/trial-reminders", handler);
  router.post("/trial-reminders", handler);
  return router;
}
