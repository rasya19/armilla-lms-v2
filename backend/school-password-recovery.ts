import { createHash, randomBytes, timingSafeEqual } from "crypto";
import nodemailer from "nodemailer";
import type { PrismaClient } from "@prisma/client";
import { isSmtpConfigured, isValidEmailFormat, normalizeMasterEmail } from "./reset-master-password.js";
import { normalizeIndonesianPhone, sendWhatsAppNotification } from "./notification-payment.js";

const RESET_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const RESET_CODE_LENGTH = 8;
const RESET_CODE_TTL_MS = 15 * 60 * 1000;
const MAX_RESET_CODE_ATTEMPTS = 5;

export type SchoolRecoveryChannel = "email" | "whatsapp";

interface StoredSchoolResetRecord {
  akunId: string;
  sekolahId: string;
  codeHash: string;
  expiresAt: string;
  attempts: number;
  maxAttempts: number;
  issuedAt: string;
}

export function normalizeSchoolAdminEmail(email: string): string {
  return normalizeMasterEmail(email);
}

export function isValidSchoolAdminEmail(email: string): boolean {
  return isValidEmailFormat(email);
}

export function isWhatsAppRecoveryConfigured(): boolean {
  return Boolean(process.env.WA_GATEWAY_URL?.trim() && process.env.WA_GATEWAY_TOKEN?.trim());
}

export function getSchoolRecoveryCapabilities(): {
  emailEnabled: boolean;
  whatsappEnabled: boolean;
} {
  return {
    emailEnabled: isSmtpConfigured(),
    whatsappEnabled: isWhatsAppRecoveryConfigured(),
  };
}

export function schoolResetTokenKey(email: string, sekolahId?: string | null): string {
  const scope = sekolahId?.trim() || "any";
  const digest = createHash("sha256")
    .update(`${scope}:${normalizeSchoolAdminEmail(email)}`)
    .digest("hex")
    .slice(0, 32);
  return `school_pwd_reset:${digest}`;
}

export function hashSchoolResetCode(email: string, code: string, sekolahId?: string | null): string {
  const scope = sekolahId?.trim() || "any";
  const normalizedCode = code.trim().toUpperCase().replace(/[\s-]+/g, "");
  return createHash("sha256")
    .update(`school-reset-v1:${scope}:${normalizeSchoolAdminEmail(email)}:${normalizedCode}`)
    .digest("hex");
}

export function generateSchoolResetCode(): string {
  const bytes = randomBytes(RESET_CODE_LENGTH);
  let code = "";
  for (let i = 0; i < RESET_CODE_LENGTH; i++) {
    code += RESET_CODE_ALPHABET[bytes[i] % RESET_CODE_ALPHABET.length];
  }
  return code;
}

function timingSafeHexEquals(a: string, b: string): boolean {
  const bufA = createHash("sha256").update(a, "utf8").digest();
  const bufB = createHash("sha256").update(b, "utf8").digest();
  return timingSafeEqual(bufA, bufB);
}

export async function issueSchoolAdminResetCode(
  prisma: PrismaClient,
  params: {
    email: string;
    akunId: string;
    sekolahId: string;
    tenantScopeId?: string | null;
    now?: Date;
  },
): Promise<{ code: string; expiresAt: Date; key: string }> {
  const now = params.now ?? new Date();
  const normalized = normalizeSchoolAdminEmail(params.email);
  const scopeId = params.tenantScopeId ?? null;
  const code = generateSchoolResetCode();
  const expiresAt = new Date(now.getTime() + RESET_CODE_TTL_MS);
  const payload: StoredSchoolResetRecord = {
    akunId: params.akunId,
    sekolahId: params.sekolahId,
    codeHash: hashSchoolResetCode(normalized, code, scopeId),
    expiresAt: expiresAt.toISOString(),
    attempts: 0,
    maxAttempts: MAX_RESET_CODE_ATTEMPTS,
    issuedAt: now.toISOString(),
  };
  const key = schoolResetTokenKey(normalized, scopeId);
  await prisma.platformSetting.upsert({
    where: { key },
    create: { key, value: JSON.stringify(payload) },
    update: { value: JSON.stringify(payload) },
  });
  return { code, expiresAt, key };
}

export async function clearSchoolAdminResetCode(
  prisma: PrismaClient,
  email: string,
  tenantScopeId?: string | null,
): Promise<void> {
  const key = schoolResetTokenKey(email, tenantScopeId);
  await prisma.platformSetting.deleteMany({ where: { key } }).catch(() => undefined);
}

export async function verifyAndConsumeSchoolAdminResetCode(
  prisma: PrismaClient,
  params: {
    email: string;
    submittedCode: string;
    tenantScopeId?: string | null;
    now?: Date;
  },
): Promise<
  | { ok: true; akunId: string; sekolahId: string }
  | { ok: false; reason: "NOT_FOUND" | "EXPIRED" | "LOCKED" | "INVALID" }
> {
  const now = params.now ?? new Date();
  const normalized = normalizeSchoolAdminEmail(params.email);
  const scopeId = params.tenantScopeId ?? null;
  const key = schoolResetTokenKey(normalized, scopeId);
  const setting = await prisma.platformSetting.findUnique({ where: { key } });
  if (!setting?.value) return { ok: false, reason: "NOT_FOUND" };

  let parsed: StoredSchoolResetRecord;
  try {
    parsed = JSON.parse(setting.value) as StoredSchoolResetRecord;
  } catch {
    await prisma.platformSetting.deleteMany({ where: { key } });
    return { ok: false, reason: "NOT_FOUND" };
  }

  if (!parsed?.akunId || !parsed?.sekolahId || !parsed?.codeHash) {
    await prisma.platformSetting.deleteMany({ where: { key } });
    return { ok: false, reason: "NOT_FOUND" };
  }

  if (scopeId && parsed.sekolahId !== scopeId) {
    return { ok: false, reason: "NOT_FOUND" };
  }

  const expiresAtMs = Date.parse(parsed.expiresAt);
  if (!Number.isFinite(expiresAtMs) || now.getTime() >= expiresAtMs) {
    await prisma.platformSetting.deleteMany({ where: { key } });
    return { ok: false, reason: "EXPIRED" };
  }

  const maxAttempts =
    typeof parsed.maxAttempts === "number" && parsed.maxAttempts > 0
      ? parsed.maxAttempts
      : MAX_RESET_CODE_ATTEMPTS;
  const attempts = typeof parsed.attempts === "number" && parsed.attempts >= 0 ? parsed.attempts : 0;
  if (attempts >= maxAttempts) {
    await prisma.platformSetting.deleteMany({ where: { key } });
    return { ok: false, reason: "LOCKED" };
  }

  const candidateHash = hashSchoolResetCode(normalized, params.submittedCode, scopeId);
  if (!timingSafeHexEquals(parsed.codeHash, candidateHash)) {
    const nextAttempts = attempts + 1;
    if (nextAttempts >= maxAttempts) {
      await prisma.platformSetting.deleteMany({ where: { key } });
      return { ok: false, reason: "LOCKED" };
    }
    await prisma.platformSetting.update({
      where: { key },
      data: { value: JSON.stringify({ ...parsed, attempts: nextAttempts }) },
    });
    return { ok: false, reason: "INVALID" };
  }

  await prisma.platformSetting.deleteMany({ where: { key } });
  return { ok: true, akunId: parsed.akunId, sekolahId: parsed.sekolahId };
}

export async function resetSchoolAdminPasswordScoped(
  prisma: PrismaClient,
  params: {
    email: string;
    akunId: string;
    sekolahId: string;
    passwordHash: string;
    tenantScopeId?: string | null;
  },
): Promise<boolean> {
  const normalized = normalizeSchoolAdminEmail(params.email);
  const resetKey = schoolResetTokenKey(normalized, params.tenantScopeId);
  return prisma.$transaction(async (tx) => {
    const account = await tx.akun.findUnique({
      where: { email: normalized },
      select: { id: true, peran: true, aktif: true, sekolahId: true, passwordHash: true },
    });
    if (
      !account ||
      account.id !== params.akunId ||
      account.peran !== "ADMIN" ||
      !account.aktif ||
      !account.sekolahId ||
      account.sekolahId !== params.sekolahId
    ) {
      return false;
    }
    if (params.tenantScopeId && account.sekolahId !== params.tenantScopeId) {
      return false;
    }
    const updated = await tx.akun.updateMany({
      where: {
        id: account.id,
        email: normalized,
        peran: "ADMIN",
        aktif: true,
        sekolahId: account.sekolahId,
        passwordHash: account.passwordHash,
      },
      data: { passwordHash: params.passwordHash, wajibGantiPassword: false },
    });
    if (updated.count !== 1) return false;
    await tx.sesiAkun.updateMany({
      where: { akunId: account.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (tx.platformSetting && typeof tx.platformSetting.deleteMany === "function") {
      await tx.platformSetting.deleteMany({ where: { key: resetKey } }).catch(() => undefined);
    }
    return true;
  });
}

function escapeHtmlText(value: string): string {
  return value.replace(/[<>&"']/g, "");
}

function formatExpiryWib(expiresAt: Date): string {
  return expiresAt.toLocaleString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  });
}

export async function sendSchoolAdminResetEmail(params: {
  to: string;
  nama: string;
  schoolName: string;
  code: string;
  expiresAt: Date;
}): Promise<{ configured: boolean; sent: boolean }> {
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASSWORD?.trim();
  if (!host || !user || !pass) {
    return { configured: false, sent: false };
  }

  const parsedPort = Number.parseInt(process.env.SMTP_PORT?.trim() || "587", 10);
  const port = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 587;
  const secure = process.env.SMTP_SECURE === "true" || port === 465;
  const from = process.env.SMTP_FROM?.trim() || user;

  const formattedCode = `${params.code.slice(0, 4)}-${params.code.slice(4)}`;
  const expiryLabel = formatExpiryWib(params.expiresAt);
  const safeName = escapeHtmlText(params.nama);
  const safeSchool = escapeHtmlText(params.schoolName);

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
    connectionTimeout: 8_000,
    greetingTimeout: 8_000,
    socketTimeout: 10_000,
  });

  await transporter.sendMail({
    from,
    to: params.to,
    subject: `Kode Pemulihan Kata Sandi Admin Sekolah (${params.schoolName}) - SIPUT PKBM`,
    text: [
      `Halo ${params.nama},`,
      "",
      `Kami menerima permintaan pemulihan kata sandi untuk akun Admin Sekolah ${params.schoolName} di SIPUT PKBM.`,
      "",
      `Kode Pemulihan: ${formattedCode}`,
      `Berlaku hingga: ${expiryLabel} WIB (15 menit)`,
      "",
      "Masukkan kode tersebut pada halaman Login Admin Sekolah -> Lupa password untuk membuat kata sandi baru.",
      "Jika Anda tidak merasa meminta pemulihan ini, abaikan email ini. Kata sandi Anda tidak akan berubah.",
    ].join("\n"),
    html: `
      <div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#f8fafc;color:#0f172a;border:1px solid #e2e8f0;border-radius:16px;">
        <p style="font-size:11px;letter-spacing:0.12em;text-transform:uppercase;color:#4f46e5;font-weight:700;margin:0;">SIPUT PKBM / ADMIN SEKOLAH</p>
        <h2 style="margin:8px 0 4px;color:#0f172a;font-size:20px;">Pemulihan Kata Sandi Admin</h2>
        <p style="margin:0 0 14px;font-size:13px;font-weight:600;color:#475569;">${safeSchool}</p>
        <p style="font-size:14px;line-height:1.6;color:#334155;">Halo <strong>${safeName}</strong>, gunakan kode pemulihan satu kali di bawah ini untuk mengatur ulang kata sandi Admin Sekolah Anda:</p>
        <div style="margin:20px 0;padding:16px;text-align:center;background:#ffffff;border:1px solid #cbd5e1;border-radius:12px;">
          <span style="font-family:monospace;font-size:28px;font-weight:800;letter-spacing:0.18em;color:#0f172a;">${formattedCode}</span>
        </div>
        <p style="font-size:13px;color:#475569;margin:0 0 10px;">Berlaku hingga <strong>${expiryLabel} WIB</strong> (15 menit) dan hanya dapat digunakan satu kali.</p>
        <p style="font-size:12px;color:#64748b;margin:0;">Jika Anda tidak meminta pemulihan ini, abaikan email ini. Akun dan kata sandi Anda tetap aman.</p>
      </div>
    `,
  });

  return { configured: true, sent: true };
}

export async function sendSchoolAdminResetWhatsApp(params: {
  phone: string | null | undefined;
  nama: string;
  schoolName: string;
  code: string;
  expiresAt: Date;
}): Promise<{ configured: boolean; sent: boolean }> {
  if (!isWhatsAppRecoveryConfigured()) {
    return { configured: false, sent: false };
  }
  const normalizedPhone = normalizeIndonesianPhone(params.phone);
  if (!normalizedPhone) {
    return { configured: true, sent: false };
  }
  const formattedCode = `${params.code.slice(0, 4)}-${params.code.slice(4)}`;
  const expiryLabel = formatExpiryWib(params.expiresAt);
  const message = [
    `*SIPUT PKBM - Pemulihan Akun Admin Sekolah*`,
    `Lembaga: ${params.schoolName}`,
    "",
    `Halo ${params.nama}, kode pemulihan kata sandi satu kali Anda adalah:`,
    `*${formattedCode}*`,
    "",
    `Berlaku hingga ${expiryLabel} WIB (15 menit).`,
    "Jangan bagikan kode ini kepada siapa pun. Abaikan pesan ini jika Anda tidak merasa meminta reset kata sandi.",
  ].join("\n");

  const sent = await sendWhatsAppNotification(normalizedPhone, message);
  return { configured: true, sent };
}
