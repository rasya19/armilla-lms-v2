import { prisma } from "./db.js";
import type { RegistrationPlan } from "./school-registration.js";

const PROMO_CODES_SETTING_KEY = "platform_promo_codes_v1";

export type PromoCodeType = "DISCOUNT_MONTHS" | "AFFILIATE";

export type PromoCodeEntry = {
  code: string;
  type: PromoCodeType;
  label: string;
  partnerName: string | null;
  discountMonths: number;
  active: boolean;
  maxUses: number | null;
  usedCount: number;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type PromoEvaluationResult =
  | {
      valid: true;
      code: string;
      type: PromoCodeType;
      label: string;
      partnerName: string | null;
      discountMonths: number;
      monthlyPrice: number;
      baseAmount: number;
      discountAmount: number;
      finalAmount: number;
      affiliateAmount: number;
      summaryNote: string;
    }
  | {
      valid: false;
      error: string;
    };

const MONTHLY_PRICE_BY_PLAN: Record<"Basic" | "Reguler" | "Pro", number> = {
  Basic: 150_000,
  Reguler: 175_000,
  Pro: 200_000,
};

const BASE_ANNUAL_BY_PLAN: Record<"Basic" | "Reguler" | "Pro", number> = {
  Basic: 1_650_000,
  Reguler: 1_925_000,
  Pro: 2_200_000,
};

const DEFAULT_PROMO_CODES: PromoCodeEntry[] = [
  {
    code: "KUNINGAN10",
    type: "DISCOUNT_MONTHS",
    label: "Promo Khusus PKBM Kuningan (Bayar 10 Bulan, Aktif 12 Bulan)",
    partnerName: "PKBM Kabupaten Kuningan",
    discountMonths: 1,
    active: true,
    maxUses: null,
    usedCount: 0,
    expiresAt: null,
    createdAt: "2026-12-24T00:00:00.000Z",
    updatedAt: "2026-12-24T00:00:00.000Z",
  },
];

export function normalizePromoCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim().toUpperCase().replace(/\s+/g, "");
  if (!cleaned) return null;
  if (cleaned.length < 3 || cleaned.length > 40) return null;
  if (!/^[A-Z0-9_-]+$/.test(cleaned)) return null;
  return cleaned;
}

function formatRupiah(amount: number): string {
  return `Rp ${Math.round(amount).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
}

function resolvePricingPlan(paket: RegistrationPlan | string | undefined): "Basic" | "Reguler" | "Pro" {
  const norm = (paket ?? "").trim().toLowerCase();
  if (norm.includes("pro") || norm.includes("enterprise") || norm.includes("tahunan")) return "Pro";
  if (norm.includes("reguler") || norm.includes("regular")) return "Reguler";
  return "Basic";
}

function sanitizeEntry(raw: unknown): PromoCodeEntry | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const code = normalizePromoCode(obj.code);
  if (!code) return null;
  const type: PromoCodeType = obj.type === "AFFILIATE" ? "AFFILIATE" : "DISCOUNT_MONTHS";
  const label =
    typeof obj.label === "string" && obj.label.trim()
      ? obj.label.trim().slice(0, 140)
      : type === "AFFILIATE"
        ? `Kode Mitra / Afiliasi (${code})`
        : "Diskon 1 Bulan (Bayar 10 Bulan, Aktif 12 Bulan)";
  const partnerName =
    typeof obj.partnerName === "string" && obj.partnerName.trim()
      ? obj.partnerName.trim().slice(0, 100)
      : null;
  const rawMonths = Number(obj.discountMonths);
  const discountMonths =
    type === "DISCOUNT_MONTHS"
      ? Number.isFinite(rawMonths) && rawMonths >= 1 && rawMonths <= 6
        ? Math.floor(rawMonths)
        : 1
      : 0;
  const active = obj.active !== false;
  const rawMax = obj.maxUses === null || obj.maxUses === "" || obj.maxUses === undefined ? null : Number(obj.maxUses);
  const maxUses = rawMax !== null && Number.isFinite(rawMax) && rawMax >= 1 ? Math.floor(rawMax) : null;
  const rawUsed = Number(obj.usedCount);
  const usedCount = Number.isFinite(rawUsed) && rawUsed >= 0 ? Math.floor(rawUsed) : 0;
  const expiresAt =
    typeof obj.expiresAt === "string" && /^\d{4}-\d{2}-\d{2}/.test(obj.expiresAt.trim())
      ? obj.expiresAt.trim().slice(0, 30)
      : null;
  const nowIso = new Date().toISOString();
  return {
    code,
    type,
    label,
    partnerName,
    discountMonths,
    active,
    maxUses,
    usedCount,
    expiresAt,
    createdAt: typeof obj.createdAt === "string" ? obj.createdAt : nowIso,
    updatedAt: typeof obj.updatedAt === "string" ? obj.updatedAt : nowIso,
  };
}

export async function listPromoCodes(): Promise<PromoCodeEntry[]> {
  try {
    const row = await prisma.platformSetting.findUnique({
      where: { key: PROMO_CODES_SETTING_KEY },
      select: { value: true },
    });
    if (!row?.value) {
      return DEFAULT_PROMO_CODES.map((item) => ({ ...item }));
    }
    const parsed = JSON.parse(row.value);
    if (!Array.isArray(parsed)) return DEFAULT_PROMO_CODES.map((item) => ({ ...item }));
    return parsed.map(sanitizeEntry).filter((item): item is PromoCodeEntry => item !== null);
  } catch {
    return DEFAULT_PROMO_CODES.map((item) => ({ ...item }));
  }
}

export async function savePromoCodes(entries: PromoCodeEntry[]): Promise<PromoCodeEntry[]> {
  const cleaned = entries.map(sanitizeEntry).filter((item): item is PromoCodeEntry => item !== null);
  const value = JSON.stringify(cleaned);
  await prisma.platformSetting.upsert({
    where: { key: PROMO_CODES_SETTING_KEY },
    create: { key: PROMO_CODES_SETTING_KEY, value },
    update: { value },
  });
  return cleaned;
}

export function evaluatePromoEntry(
  entry: PromoCodeEntry,
  paket: RegistrationPlan | string | undefined,
  now = new Date(),
): PromoEvaluationResult {
  if (!entry.active) {
    return { valid: false, error: `Kode promo "${entry.code}" sedang tidak aktif.` };
  }
  if (entry.expiresAt) {
    const expDate = new Date(entry.expiresAt.length === 10 ? `${entry.expiresAt}T23:59:59.999Z` : entry.expiresAt);
    if (!Number.isNaN(expDate.getTime()) && expDate.getTime() < now.getTime()) {
      return { valid: false, error: `Masa berlaku kode promo "${entry.code}" telah berakhir.` };
    }
  }
  if (entry.maxUses !== null && entry.usedCount >= entry.maxUses) {
    return { valid: false, error: `Kuota pemakaian kode promo "${entry.code}" sudah habis.` };
  }

  const planKey = resolvePricingPlan(paket);
  const monthlyPrice = MONTHLY_PRICE_BY_PLAN[planKey];
  const baseAmount = BASE_ANNUAL_BY_PLAN[planKey];

  if (entry.type === "AFFILIATE") {
    const affiliateAmount = monthlyPrice;
    const partnerSuffix = entry.partnerName ? ` · Mitra: ${entry.partnerName}` : "";
    return {
      valid: true,
      code: entry.code,
      type: "AFFILIATE",
      label: entry.label,
      partnerName: entry.partnerName,
      discountMonths: 0,
      monthlyPrice,
      baseAmount,
      discountAmount: 0,
      finalAmount: baseAmount,
      affiliateAmount,
      summaryNote: `Kode Mitra: ${entry.code}${partnerSuffix} (Alokasi Afiliasi 1 Bln: ${formatRupiah(affiliateAmount)})`,
    };
  }

  const discountAmount = Math.min(baseAmount, monthlyPrice * entry.discountMonths);
  const finalAmount = Math.max(0, baseAmount - discountAmount);
  const paidMonths = Math.max(1, 11 - entry.discountMonths);
  return {
    valid: true,
    code: entry.code,
    type: "DISCOUNT_MONTHS",
    label: entry.label,
    partnerName: entry.partnerName,
    discountMonths: entry.discountMonths,
    monthlyPrice,
    baseAmount,
    discountAmount,
    finalAmount,
    affiliateAmount: 0,
    summaryNote: `Kode Promo: ${entry.code} (Potongan ${entry.discountMonths} Bln -${formatRupiah(discountAmount)} → Bayar ${paidMonths} Bln: ${formatRupiah(finalAmount)}, Aktif 12 Bln)`,
  };
}

export async function validatePromoCode(
  rawCode: unknown,
  paket: RegistrationPlan | string | undefined,
): Promise<PromoEvaluationResult> {
  const code = normalizePromoCode(rawCode);
  if (!code) {
    return { valid: false, error: "Format kode promo tidak valid (gunakan huruf/angka tanpa spasi)." };
  }
  const list = await listPromoCodes();
  const entry = list.find((item) => item.code === code);
  if (!entry) {
    return { valid: false, error: `Kode promo "${code}" tidak ditemukan.` };
  }
  return evaluatePromoEntry(entry, paket);
}

export async function incrementPromoCodeUsage(rawCode: string): Promise<void> {
  const code = normalizePromoCode(rawCode);
  if (!code) return;
  try {
    const list = await listPromoCodes();
    const idx = list.findIndex((item) => item.code === code);
    if (idx < 0) return;
    list[idx] = {
      ...list[idx],
      usedCount: list[idx].usedCount + 1,
      updatedAt: new Date().toISOString(),
    };
    await savePromoCodes(list);
  } catch (error) {
    console.error("Gagal memperbarui counter kode promo:", error);
  }
}
