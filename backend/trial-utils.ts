import { isValidPasswordLength } from "./password.js";
import {
  formatStructuredRegionLabel,
  parseRegistrationPlan,
  parseStructuredRegion,
  type RegistrationPlan,
  type StructuredRegion,
} from "./school-registration.js";

export const TRIAL_DURATION_DAYS = 7;
export const DAY_MS = 24 * 60 * 60 * 1000;

export const RESERVED_TRIAL_SLUGS = new Set([
  "www",
  "api",
  "app",
  "admin",
  "master",
  "dinas",
  "lms",
  "login",
  "daftar",
  "register",
  "ppdb",
  "ujian",
  "assets",
  "public",
  "sandbox",
  "pkbm",
  "siput",
  "coba-gratis",
  "trial",
  "mail",
  "cdn",
  "static",
]);

export const TRIAL_EXPIRED_CODE = "TRIAL_EXPIRED" as const;
export const TENANT_EXPIRED_CODE = "TENANT_EXPIRED" as const;
export const TENANT_SUSPENDED_CODE = "TENANT_SUSPENDED" as const;

export type TrialCheckTenant = {
  status: "ACTIVE" | "SUSPENDED";
  plan?: string | null;
  expiresAt?: Date | string | null;
};

export type TenantTrialBlockReason = "NOT_FOUND" | "SUSPENDED" | "EXPIRED" | null;

export type TenantTrialEvaluation = {
  accessible: boolean;
  reason: TenantTrialBlockReason;
  isTrial: boolean;
  expiresAt: Date | null;
};

export type TrialExpiredPayload = {
  error: typeof TRIAL_EXPIRED_CODE;
  code: typeof TENANT_EXPIRED_CODE;
  message: string;
  expiresAt: string | null;
};

export type TenantSuspendedPayload = {
  error: typeof TENANT_SUSPENDED_CODE;
  code: typeof TENANT_SUSPENDED_CODE;
  message: string;
  expiresAt: string | null;
};

export function isTrialPlan(plan: string | null | undefined): boolean {
  if (typeof plan !== "string") return false;
  const normalized = plan.trim().toLowerCase().replace(/[_-]+/g, " ");
  return /\b(trial|uji\s*coba|coba\s*gratis)\b/.test(normalized);
}

function parseServerDate(value: Date | string | null | undefined): { valid: boolean; date: Date | null } {
  if (value == null || value === "") return { valid: true, date: null };
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) return { valid: false, date: null };
  return { valid: true, date: parsed };
}

export function calculateTrialEndDate(startDate = new Date(), days = TRIAL_DURATION_DAYS): Date {
  return new Date(startDate.getTime() + days * DAY_MS);
}

/**
 * Evaluates tenant access strictly against server time (`now = new Date()`).
 * - Suspended tenants are always blocked (`SUSPENDED`).
 * - Any `TRIAL` plan without a valid `expiresAt` date fails closed (`EXPIRED`).
 * - Any tenant with `expiresAt` <= server `now` (or malformed `expiresAt`) is `EXPIRED`.
 * - Active paid plans (`ACTIVE`, `basic`, `reguler`, `pro`, `tahunan`) with `expiresAt === null` or future `expiresAt` remain accessible.
 */
export function evaluateTenantTrialAccess(
  tenant: TrialCheckTenant | null | undefined,
  now: Date = new Date(),
): TenantTrialEvaluation {
  if (!tenant) {
    return { accessible: false, reason: "NOT_FOUND", isTrial: false, expiresAt: null };
  }
  const trial = isTrialPlan(tenant.plan);
  const parsedExpiry = parseServerDate(tenant.expiresAt);
  if (tenant.status !== "ACTIVE") {
    return { accessible: false, reason: "SUSPENDED", isTrial: trial, expiresAt: parsedExpiry.date };
  }
  if (!parsedExpiry.valid) {
    return { accessible: false, reason: "EXPIRED", isTrial: trial, expiresAt: null };
  }
  if (trial && parsedExpiry.date === null) {
    return { accessible: false, reason: "EXPIRED", isTrial: true, expiresAt: null };
  }
  if (parsedExpiry.date !== null && now.getTime() >= parsedExpiry.date.getTime()) {
    return { accessible: false, reason: "EXPIRED", isTrial: trial, expiresAt: parsedExpiry.date };
  }
  return { accessible: true, reason: null, isTrial: trial, expiresAt: parsedExpiry.date };
}

export function isTrialExpired(
  expiresAt: Date | string | null | undefined,
  now: Date = new Date(),
  plan?: string | null,
): boolean {
  const parsed = parseServerDate(expiresAt);
  if (!parsed.valid) return true;
  if (parsed.date === null) return isTrialPlan(plan);
  return now.getTime() >= parsed.date.getTime();
}

export function buildTrialExpiredPayload(expiresAt?: Date | string | null): TrialExpiredPayload {
  const parsed = parseServerDate(expiresAt);
  const iso = parsed.valid && parsed.date ? parsed.date.toISOString() : null;
  const message = iso
    ? `Masa uji coba lembaga telah berakhir pada ${formatIndonesianDateTime(iso)}. Silakan hubungi admin untuk aktivasi.`
    : "Masa uji coba lembaga telah berakhir. Silakan hubungi admin untuk aktivasi.";
  return {
    error: TRIAL_EXPIRED_CODE,
    code: TENANT_EXPIRED_CODE,
    message,
    expiresAt: iso,
  };
}

export function buildTenantSuspendedPayload(expiresAt?: Date | string | null): TenantSuspendedPayload {
  const parsed = parseServerDate(expiresAt);
  const iso = parsed.valid && parsed.date ? parsed.date.toISOString() : null;
  return {
    error: TENANT_SUSPENDED_CODE,
    code: TENANT_SUSPENDED_CODE,
    message: "Akses lembaga sedang dinonaktifkan oleh pengelola.",
    expiresAt: iso,
  };
}

export function formatIndonesianDateTime(value: Date | string | null | undefined): string {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  });
}

export type ParsedTrialSignup = StructuredRegion & {
  namaSekolah: string;
  slug: string;
  autoSlug: boolean;
  npsn: string;
  wilayah: string | null;
  namaKontak: string;
  emailKontak: string;
  teleponKontak: string;
  password: string;
  planSlug: "basic" | "reguler" | "pro";
  paketLabel: RegistrationPlan;
};

export const MAX_SCHOOL_SLUG_LENGTH = 48;
const BASE_SLUG_MAX_LENGTH = 40;

export function normalizeSlugCandidate(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_SCHOOL_SLUG_LENGTH);
}

/**
 * Generates a clean lowercase alphanumeric base slug from a school/PKBM name.
 * Example: "PKBM AL BAROKAH" -> "albarokah".
 */
export function generateSchoolBaseSlug(namaSekolah: string): string {
  const ascii = namaSekolah
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();

  const withoutPrefix = ascii.replace(/^pkbm(?:[\s._-]+|$)/i, "").trim();
  const strippedCandidate = withoutPrefix.replace(/[^a-z0-9]+/g, "");
  if (strippedCandidate.length >= 3) {
    return strippedCandidate.slice(0, BASE_SLUG_MAX_LENGTH);
  }

  const fullCandidate = ascii.replace(/[^a-z0-9]+/g, "");
  if (fullCandidate.length >= 3) {
    return fullCandidate.slice(0, BASE_SLUG_MAX_LENGTH);
  }

  if (fullCandidate.length > 0) {
    return `pkbm${fullCandidate}`.slice(0, BASE_SLUG_MAX_LENGTH);
  }

  return "sekolah";
}

/**
 * Picks the base slug if unused & not reserved, otherwise appends sequential
 * numeric suffixes (`1`, `2`, `3`, ...) until an available slug is found.
 */
export function pickNextAvailableSlug(
  baseSlug: string,
  takenSlugs: Iterable<string>,
  reservedSlugs: ReadonlySet<string> = RESERVED_TRIAL_SLUGS,
): string {
  const normalizedBase = baseSlug.trim().toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, BASE_SLUG_MAX_LENGTH) || "sekolah";
  const taken = new Set<string>();
  for (const slug of takenSlugs) {
    if (typeof slug === "string" && slug.trim()) {
      taken.add(slug.trim().toLowerCase());
    }
  }

  if (!taken.has(normalizedBase) && !reservedSlugs.has(normalizedBase)) {
    return normalizedBase;
  }

  for (let suffixNum = 1; suffixNum <= 100_000; suffixNum += 1) {
    const suffix = String(suffixNum);
    const prefix = normalizedBase.slice(0, Math.max(1, MAX_SCHOOL_SLUG_LENGTH - suffix.length));
    const candidate = `${prefix}${suffix}`;
    if (!taken.has(candidate) && !reservedSlugs.has(candidate)) {
      return candidate;
    }
  }

  throw new Error("Tidak dapat menentukan subdomain unik yang tersedia.");
}

export type SchoolSlugLookupRepo = {
  findMany?: (args: {
    where: { slug: { startsWith: string } };
    select: { slug: true };
  }) => Promise<Array<{ slug: string }>>;
  findUnique: (args: {
    where: { slug: string };
    select: { id: true };
  }) => Promise<{ id: string } | null>;
};

export async function resolveUniqueSchoolSlug(
  sekolahRepo: SchoolSlugLookupRepo,
  baseSlug: string,
  extraExcluded: Iterable<string> = [],
): Promise<string> {
  const normalizedBase = baseSlug.trim().toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, BASE_SLUG_MAX_LENGTH) || "sekolah";
  const taken = new Set<string>();
  for (const item of extraExcluded) {
    if (typeof item === "string" && item.trim()) {
      taken.add(item.trim().toLowerCase());
    }
  }

  if (typeof sekolahRepo.findMany === "function") {
    const existing = await sekolahRepo.findMany({
      where: { slug: { startsWith: normalizedBase } },
      select: { slug: true },
    });
    for (const row of existing) {
      if (row && typeof row.slug === "string") {
        taken.add(row.slug.trim().toLowerCase());
      }
    }
    return pickNextAvailableSlug(normalizedBase, taken);
  }

  let candidate = pickNextAvailableSlug(normalizedBase, taken);
  for (let attempt = 0; attempt < 1000; attempt += 1) {
    const exists = await sekolahRepo.findUnique({ where: { slug: candidate }, select: { id: true } });
    if (!exists) return candidate;
    taken.add(candidate);
    candidate = pickNextAvailableSlug(normalizedBase, taken);
  }

  throw new Error("Tidak dapat menentukan subdomain unik yang tersedia.");
}

export function parseTrialSignup(
  input: unknown,
): { ok: true; data: ParsedTrialSignup } | { ok: false; error: string } {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return { ok: false, error: "Payload pendaftaran uji coba tidak valid." };
  }
  const body = input as Record<string, unknown>;
  const namaSekolah = typeof body.namaSekolah === "string" ? body.namaSekolah.replace(/\s+/g, " ").trim() : "";
  const rawSlug = typeof body.slug === "string" ? body.slug.trim().toLowerCase() : "";
  const autoSlug = rawSlug.length === 0;
  const rawNpsn = typeof body.npsn === "string" ? body.npsn.trim().toUpperCase() : "";
  const structuredRegion = parseStructuredRegion(body);
  if (!structuredRegion) {
    return { ok: false, error: "Data wilayah (provinsi, kabupaten/kota, kecamatan) tidak valid." };
  }
  const rawWilayah = typeof body.wilayah === "string" ? body.wilayah.trim() : "";
  const wilayah = rawWilayah || formatStructuredRegionLabel(structuredRegion) || "";
  const namaKontak = typeof body.namaKontak === "string" ? body.namaKontak.trim() : "";
  const emailKontak = typeof body.emailKontak === "string" ? body.emailKontak.trim().toLowerCase() : "";
  const teleponKontak = typeof body.teleponKontak === "string" ? body.teleponKontak.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";

  if (namaSekolah.length < 3 || namaSekolah.length > 200) {
    return { ok: false, error: "Nama sekolah / PKBM wajib diisi (3–200 karakter)." };
  }
  const resolvedBaseSlug = autoSlug ? generateSchoolBaseSlug(namaSekolah) : rawSlug;
  if (
    !autoSlug &&
    (!/^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])?$/.test(resolvedBaseSlug) || RESERVED_TRIAL_SLUGS.has(resolvedBaseSlug))
  ) {
    return {
      ok: false,
      error: "Subdomain portal harus 3–48 karakter huruf kecil, angka, atau tanda hubung, dan bukan kata tercadang sistem.",
    };
  }
  if (!rawNpsn || !/^(?:\d{8}|[PK]\d{7})$/.test(rawNpsn)) {
    return {
      ok: false,
      error: "NPSN wajib diisi saat pendaftaran (8 angka atau huruf P/K diikuti 7 angka) dan akan dikunci permanen setelah akun aktif.",
    };
  }
  if (wilayah.length > 200) {
    return { ok: false, error: "Nama wilayah maksimal 200 karakter." };
  }
  if (namaKontak.length < 2 || namaKontak.length > 120) {
    return { ok: false, error: "Nama penanggung jawab / admin wajib diisi (2–120 karakter)." };
  }
  if (!emailKontak || emailKontak.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailKontak)) {
    return { ok: false, error: "Masukkan alamat email admin sekolah yang valid." };
  }
  if (!/^[+0-9 ()-]{6,30}$/.test(teleponKontak)) {
    return { ok: false, error: "Nomor telepon / WhatsApp wajib diisi dengan benar (6–30 digit)." };
  }
  if (!isValidPasswordLength(password)) {
    return { ok: false, error: "Kata sandi login admin wajib 6–1024 karakter." };
  }

  // Uji coba gratis 7 hari selalu membuka seluruh fitur Paket Pro untuk menarik calon klien berlangganan.
  const parsedPlan = parseRegistrationPlan(body.paket ?? body.plan ?? "Pro");
  if (parsedPlan === null) {
    return { ok: false, error: "Pilihan paket uji coba tidak valid." };
  }
  const resolvedLabel: RegistrationPlan = "Pro";
  const planSlug: "basic" | "reguler" | "pro" = "pro";

  return {
    ok: true,
    data: {
      namaSekolah,
      slug: resolvedBaseSlug,
      autoSlug,
      npsn: rawNpsn,
      wilayah: wilayah || null,
      ...structuredRegion,
      namaKontak,
      emailKontak,
      teleponKontak,
      password,
      planSlug,
      paketLabel: resolvedLabel,
    },
  };
}
