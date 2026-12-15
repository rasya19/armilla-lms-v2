import { createHash, randomBytes, timingSafeEqual } from "crypto";
import nodemailer from "nodemailer";
import type { PrismaClient } from "@prisma/client";
import { isValidEmailFormat, normalizeMasterEmail } from "./reset-master-password.js";
import { normalizeIndonesianPhone } from "./notification-payment.js";

const RESET_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const RESET_CODE_LENGTH = 8;
const RESET_CODE_TTL_MS = 15 * 60 * 1000;
const MAX_RESET_CODE_ATTEMPTS = 5;

const TEMP_PW_UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const TEMP_PW_LOWER = "abcdefghjkmnpqrstuvwxyz";
const TEMP_PW_DIGITS = "23456789";
const TEMP_PW_ALL = `${TEMP_PW_UPPER}${TEMP_PW_LOWER}${TEMP_PW_DIGITS}`;
const TEMP_PW_LENGTH = 10;

const DEFAULT_FONNTE_URL = "https://api.fonnte.com/send";

export type SchoolRecoveryChannel = "email" | "whatsapp";

export type ParsedSchoolRecoveryIdentifier =
  | { kind: "email"; value: string }
  | { kind: "phone"; value: string }
  | { kind: "invalid" };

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

export function parseSchoolRecoveryIdentifier(raw: string): ParsedSchoolRecoveryIdentifier {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 254) return { kind: "invalid" };
  if (trimmed.includes("@")) {
    return isValidSchoolAdminEmail(trimmed)
      ? { kind: "email", value: normalizeSchoolAdminEmail(trimmed) }
      : { kind: "invalid" };
  }
  const normalizedPhone = normalizeIndonesianPhone(trimmed);
  if (normalizedPhone) {
    return { kind: "phone", value: normalizedPhone };
  }
  return { kind: "invalid" };
}

export function getSmtpConfig(): {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
} | null {
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASSWORD?.trim() || process.env.SMTP_PASS?.trim();
  if (!host || !user || !pass) return null;

  const parsedPort = Number.parseInt(process.env.SMTP_PORT?.trim() || "587", 10);
  const port = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 587;
  const secure = process.env.SMTP_SECURE === "true" || port === 465;
  const from = process.env.SMTP_FROM?.trim() || user;
  return { host, port, secure, user, pass, from };
}

export function isSchoolSmtpConfigured(): boolean {
  return getSmtpConfig() !== null;
}

export function getWhatsAppGatewayConfig(): { url: string; token: string } | null {
  const customUrl = process.env.WA_GATEWAY_URL?.trim();
  const customToken = process.env.WA_GATEWAY_TOKEN?.trim();
  const fonnteToken = process.env.FONNTE_TOKEN?.trim();

  if (customUrl && customToken) {
    return { url: customUrl, token: customToken };
  }
  if (fonnteToken) {
    return { url: customUrl || DEFAULT_FONNTE_URL, token: fonnteToken };
  }
  if (customToken) {
    return { url: DEFAULT_FONNTE_URL, token: customToken };
  }
  return null;
}

export function isWhatsAppRecoveryConfigured(): boolean {
  return getWhatsAppGatewayConfig() !== null;
}

export function getSchoolRecoveryCapabilities(): {
  emailEnabled: boolean;
  whatsappEnabled: boolean;
} {
  return {
    emailEnabled: isSchoolSmtpConfigured(),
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

export function generateTemporarySchoolPassword(): string {
  const bytes = randomBytes(TEMP_PW_LENGTH + 8);
  const chars: string[] = [
    TEMP_PW_UPPER[bytes[0] % TEMP_PW_UPPER.length],
    TEMP_PW_LOWER[bytes[1] % TEMP_PW_LOWER.length],
    TEMP_PW_DIGITS[bytes[2] % TEMP_PW_DIGITS.length],
    TEMP_PW_UPPER[bytes[3] % TEMP_PW_UPPER.length],
  ];
  for (let i = chars.length; i < TEMP_PW_LENGTH; i++) {
    chars.push(TEMP_PW_ALL[bytes[i] % TEMP_PW_ALL.length]);
  }
  // Fisher-Yates shuffle using remaining random bytes
  for (let i = chars.length - 1; i > 0; i--) {
    const j = bytes[TEMP_PW_LENGTH + (i % 8)] % (i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join("");
}

function timingSafeHexEquals(a: string, b: string): boolean {
  const bufA = createHash("sha256").update(a, "utf8").digest();
  const bufB = createHash("sha256").update(b, "utf8").digest();
  return timingSafeEqual(bufA, bufB);
}

export function doesSchoolAdminPhoneMatch(
  registeredPhone: string | null | undefined,
  submittedPhone: string | null | undefined,
): boolean {
  const normalizedRegistered = normalizeIndonesianPhone(registeredPhone);
  if (!normalizedRegistered) return false;
  if (typeof submittedPhone !== "string" || !submittedPhone.trim()) return true;
  const normalizedSubmitted = normalizeIndonesianPhone(submittedPhone);
  if (!normalizedSubmitted) return false;
  return timingSafeHexEquals(normalizedRegistered, normalizedSubmitted);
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

async function sendFonnteOrGatewayMessage(phone: string | null | undefined, message: string): Promise<{ configured: boolean; sent: boolean }> {
  const config = getWhatsAppGatewayConfig();
  if (!config) {
    return { configured: false, sent: false };
  }
  const target = normalizeIndonesianPhone(phone);
  if (!target || !message.trim()) {
    return { configured: true, sent: false };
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
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      return { configured: true, sent: false };
    }
    const payload = (await response.json().catch(() => null)) as { status?: unknown } | null;
    if (payload && payload.status === false) {
      return { configured: true, sent: false };
    }
    return { configured: true, sent: true };
  } catch (error) {
    console.warn("Pengiriman WhatsApp Fonnte gagal:", error instanceof Error ? error.message : "UnknownError");
    return { configured: true, sent: false };
  }
}

export async function sendSchoolAdminTemporaryPasswordEmail(params: {
  to: string;
  nama: string;
  schoolName: string;
  temporaryPassword: string;
}): Promise<{ configured: boolean; sent: boolean }> {
  const smtp = getSmtpConfig();
  if (!smtp) {
    return { configured: false, sent: false };
  }

  const safeName = escapeHtmlText(params.nama);
  const safeSchool = escapeHtmlText(params.schoolName);
  const safeEmail = escapeHtmlText(params.to);
  const safeTempPw = escapeHtmlText(params.temporaryPassword);

  const transporter = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    auth: { user: smtp.user, pass: smtp.pass },
    connectionTimeout: 8_000,
    greetingTimeout: 8_000,
    socketTimeout: 10_000,
  });

  await transporter.sendMail({
    from: smtp.from,
    to: params.to,
    subject: `Password Baru Sementara Admin Sekolah (${params.schoolName}) - SIPUT PKBM`,
    text: [
      `Halo ${params.nama},`,
      "",
      `Permintaan reset password akun Admin Sekolah ${params.schoolName} di SIPUT PKBM telah diproses.`,
      "",
      `Email Login: ${params.to}`,
      `Password Baru Sementara: ${params.temporaryPassword}`,
      "",
      "Gunakan password baru sementara tersebut untuk masuk ke portal Admin Sekolah, lalu segera ubah kata sandi Anda melalui menu Profil / Ganti Password.",
      "Semua sesi login sebelumnya telah dicabut otomatis demi keamanan akun Anda.",
    ].join("\n"),
    html: `
      <div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#f8fafc;color:#0f172a;border:1px solid #e2e8f0;border-radius:16px;">
        <p style="font-size:11px;letter-spacing:0.12em;text-transform:uppercase;color:#4f46e5;font-weight:700;margin:0;">SIPUT PKBM / ADMIN SEKOLAH</p>
        <h2 style="margin:8px 0 4px;color:#0f172a;font-size:20px;">Password Baru Sementara</h2>
        <p style="margin:0 0 14px;font-size:13px;font-weight:600;color:#475569;">${safeSchool}</p>
        <p style="font-size:14px;line-height:1.6;color:#334155;">Halo <strong>${safeName}</strong>, berikut adalah password baru sementara untuk akun Admin Sekolah (<strong>${safeEmail}</strong>):</p>
        <div style="margin:20px 0;padding:16px;text-align:center;background:#ffffff;border:1px solid #cbd5e1;border-radius:12px;">
          <span style="font-family:monospace;font-size:26px;font-weight:800;letter-spacing:0.14em;color:#0f172a;">${safeTempPw}</span>
        </div>
        <p style="font-size:13px;color:#475569;margin:0 0 10px;">Silakan masuk menggunakan password di atas dan segera ubah kata sandi Anda melalui menu <strong>Ganti Password</strong>.</p>
        <p style="font-size:12px;color:#64748b;margin:0;">Demi keamanan, seluruh sesi login sebelumnya telah dicabut otomatis.</p>
      </div>
    `,
  });

  return { configured: true, sent: true };
}

export async function sendSchoolAdminTemporaryPasswordWhatsApp(params: {
  phone: string | null | undefined;
  email: string;
  nama: string;
  schoolName: string;
  temporaryPassword: string;
}): Promise<{ configured: boolean; sent: boolean }> {
  const message = [
    `*SIPUT PKBM - Reset Password Akun Admin*`,
    `Lembaga: ${params.schoolName}`,
    "",
    `Halo ${params.nama}, permintaan reset password Anda telah diproses.`,
    "",
    `Email Login: ${params.email}`,
    `Password Baru Sementara: *${params.temporaryPassword}*`,
    "",
    "Silakan masuk menggunakan password sementara di atas, lalu segera ganti kata sandi Anda di menu Ganti Password.",
    "Demi keamanan, seluruh sesi login sebelumnya telah dicabut otomatis.",
  ].join("\n");

  return sendFonnteOrGatewayMessage(params.phone, message);
}

export async function sendTrialWelcomeEmail(params: {
  to: string;
  nama: string;
  schoolName: string;
  subdomain: string;
  portalUrl: string;
  loginUrl: string;
  password: string;
  trialDays: number;
  endDateLabel: string;
}): Promise<{ configured: boolean; sent: boolean }> {
  const smtp = getSmtpConfig();
  if (!smtp) {
    return { configured: false, sent: false };
  }

  const safeName = escapeHtmlText(params.nama);
  const safeSchool = escapeHtmlText(params.schoolName);
  const safeSubdomain = escapeHtmlText(params.subdomain);
  const safePortalUrl = escapeHtmlText(params.portalUrl);
  const safeLoginUrl = escapeHtmlText(params.loginUrl);
  const safeEmail = escapeHtmlText(params.to);
  const safePassword = escapeHtmlText(params.password);
  const safeEndDate = escapeHtmlText(params.endDateLabel);

  const transporter = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    auth: { user: smtp.user, pass: smtp.pass },
    connectionTimeout: 7_000,
    greetingTimeout: 7_000,
    socketTimeout: 8_000,
  });

  await transporter.sendMail({
    from: smtp.from,
    to: params.to,
    subject: `Selamat Datang di SIPUT PKBM! Akses Portal ${params.schoolName}`,
    text: [
      `Selamat datang ${params.nama}!`,
      "",
      `Pendaftaran Uji Coba Gratis ${params.trialDays} Hari (akses penuh fitur Paket Pro) untuk ${params.schoolName} di SIPUT PKBM telah berhasil diaktifkan.`,
      "",
      "Informasi Akses Portal Lembaga Anda:",
      `- Subdomain Portal: ${params.portalUrl}`,
      `- Halaman Login Admin: ${params.loginUrl}`,
      `- Username / Email Admin: ${params.to}`,
      `- Password Admin: ${params.password}`,
      `- Masa Aktif Uji Coba: s.d. ${params.endDateLabel}`,
      "",
      "Simpan informasi akses ini dengan baik agar mudah masuk kapan saja. Demi keamanan, Anda juga dapat mengganti kata sandi secara berkala melalui menu Profil / Ganti Password.",
      "",
      "Salam hangat,",
      "Tim SIPUT PKBM · Rasyatech Digital Zenith",
    ].join("\n"),
    html: `
      <div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:560px;margin:0 auto;padding:24px;background:#f8fafc;color:#0f172a;border:1px solid #e2e8f0;border-radius:16px;">
        <p style="font-size:11px;letter-spacing:0.12em;text-transform:uppercase;color:#0284c7;font-weight:700;margin:0;">SIPUT PKBM · UJI COBA GRATIS ${params.trialDays} HARI</p>
        <h2 style="margin:8px 0 4px;color:#0f172a;font-size:21px;">Selamat Datang di SIPUT PKBM!</h2>
        <p style="margin:0 0 14px;font-size:13px;font-weight:600;color:#475569;">${safeSchool}</p>
        <p style="font-size:14px;line-height:1.6;color:#334155;">Halo <strong>${safeName}</strong>, selamat! Pendaftaran uji coba gratis ${params.trialDays} hari (akses penuh semua fitur Paket Pro) untuk lembaga Anda sudah aktif dan siap digunakan.</p>
        <div style="margin:18px 0;padding:16px;background:#ffffff;border:1px solid #cbd5e1;border-radius:12px;font-size:13px;line-height:1.7;">
          <p style="margin:0 0 6px;"><strong>Subdomain Portal:</strong> <a href="${safePortalUrl}" style="color:#0369a1;font-family:monospace;font-weight:700;">${safeSubdomain}</a></p>
          <p style="margin:0 0 6px;"><strong>Link Login Admin:</strong> <a href="${safeLoginUrl}" style="color:#0369a1;font-family:monospace;font-weight:700;">${safeLoginUrl}</a></p>
          <p style="margin:0 0 6px;"><strong>Username / Email:</strong> <span style="font-family:monospace;font-weight:700;">${safeEmail}</span></p>
          <p style="margin:0 0 6px;"><strong>Password:</strong> <span style="font-family:monospace;font-weight:700;background:#f1f5f9;padding:2px 6px;border-radius:6px;">${safePassword}</span></p>
          <p style="margin:0;"><strong>Aktif hingga:</strong> <span style="color:#b45309;font-weight:700;">${safeEndDate}</span></p>
        </div>
        <p style="margin:16px 0 12px;text-align:center;">
          <a href="${safeLoginUrl}" style="display:inline-block;padding:11px 22px;background:#0f172a;color:#ffffff;text-decoration:none;border-radius:10px;font-weight:700;font-size:14px;">Buka Halaman Login Admin</a>
        </p>
        <p style="font-size:12px;color:#64748b;margin:0;">Simpan informasi akses ini dengan aman. Akses akan otomatis terkunci setelah ${params.trialDays} hari apabila belum diperpanjang ke paket langganan resmi.</p>
      </div>
    `,
  });

  return { configured: true, sent: true };
}
