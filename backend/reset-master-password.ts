import { createHash, randomBytes, timingSafeEqual } from "crypto";
import nodemailer from "nodemailer";
import type { PrismaClient } from "@prisma/client";

const RESET_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const RESET_CODE_LENGTH = 8;
const RESET_CODE_TTL_MS = 15 * 60 * 1000;
const MAX_RESET_CODE_ATTEMPTS = 5;
const MIN_RECOVERY_KEY_LENGTH = 16;

interface StoredResetRecord {
  akunId: string;
  codeHash: string;
  expiresAt: string;
  attempts: number;
  maxAttempts: number;
  issuedAt: string;
}

export function normalizeMasterEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmailFormat(email: string): boolean {
  const normalized = normalizeMasterEmail(email);
  return normalized.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized);
}

export function masterResetTokenKey(email: string): string {
  const digest = createHash("sha256").update(normalizeMasterEmail(email)).digest("hex").slice(0, 32);
  return `master_pwd_reset:${digest}`;
}

export function hashResetCode(email: string, code: string): string {
  const normalizedCode = code.trim().toUpperCase().replace(/[\s-]+/g, "");
  return createHash("sha256")
    .update(`master-reset-v1:${normalizeMasterEmail(email)}:${normalizedCode}`)
    .digest("hex");
}

export function generateMasterResetCode(): string {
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

export function getConfiguredRecoveryKey(): string | null {
  const primary = process.env.MASTER_RECOVERY_KEY?.trim();
  if (primary && primary.length >= MIN_RECOVERY_KEY_LENGTH) return primary;
  const fallback = process.env.MASTER_PROVISION_SECRET?.trim();
  if (fallback && fallback.length >= MIN_RECOVERY_KEY_LENGTH) return fallback;
  return null;
}

export function verifyMasterRecoveryKey(candidate: string): boolean {
  const expected = getConfiguredRecoveryKey();
  const provided = candidate.trim();
  if (!expected || provided.length < MIN_RECOVERY_KEY_LENGTH) return false;
  return timingSafeHexEquals(expected, provided);
}

export function isSmtpConfigured(): boolean {
  return Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASSWORD?.trim(),
  );
}

export function getMasterRecoveryCapabilities(): {
  emailEnabled: boolean;
  recoveryKeyEnabled: boolean;
} {
  return {
    emailEnabled: isSmtpConfigured(),
    recoveryKeyEnabled: getConfiguredRecoveryKey() !== null,
  };
}

export async function issueMasterResetCode(
  prisma: PrismaClient,
  email: string,
  akunId: string,
  now: Date = new Date(),
): Promise<{ code: string; expiresAt: Date }> {
  const normalized = normalizeMasterEmail(email);
  const code = generateMasterResetCode();
  const expiresAt = new Date(now.getTime() + RESET_CODE_TTL_MS);
  const payload: StoredResetRecord = {
    akunId,
    codeHash: hashResetCode(normalized, code),
    expiresAt: expiresAt.toISOString(),
    attempts: 0,
    maxAttempts: MAX_RESET_CODE_ATTEMPTS,
    issuedAt: now.toISOString(),
  };
  const key = masterResetTokenKey(normalized);
  await prisma.platformSetting.upsert({
    where: { key },
    create: { key, value: JSON.stringify(payload) },
    update: { value: JSON.stringify(payload) },
  });
  return { code, expiresAt };
}

export async function verifyAndConsumeMasterResetCode(
  prisma: PrismaClient,
  email: string,
  submittedCode: string,
  now: Date = new Date(),
): Promise<{ ok: true; akunId: string } | { ok: false; reason: "NOT_FOUND" | "EXPIRED" | "LOCKED" | "INVALID" }> {
  const normalized = normalizeMasterEmail(email);
  const key = masterResetTokenKey(normalized);
  const setting = await prisma.platformSetting.findUnique({ where: { key } });
  if (!setting?.value) return { ok: false, reason: "NOT_FOUND" };

  let parsed: StoredResetRecord;
  try {
    parsed = JSON.parse(setting.value) as StoredResetRecord;
  } catch {
    await prisma.platformSetting.deleteMany({ where: { key } });
    return { ok: false, reason: "NOT_FOUND" };
  }

  const expiresAtMs = Date.parse(parsed.expiresAt);
  if (!Number.isFinite(expiresAtMs) || now.getTime() >= expiresAtMs) {
    await prisma.platformSetting.deleteMany({ where: { key } });
    return { ok: false, reason: "EXPIRED" };
  }

  const maxAttempts = typeof parsed.maxAttempts === "number" && parsed.maxAttempts > 0 ? parsed.maxAttempts : MAX_RESET_CODE_ATTEMPTS;
  const attempts = typeof parsed.attempts === "number" && parsed.attempts >= 0 ? parsed.attempts : 0;
  if (attempts >= maxAttempts) {
    await prisma.platformSetting.deleteMany({ where: { key } });
    return { ok: false, reason: "LOCKED" };
  }

  const candidateHash = hashResetCode(normalized, submittedCode);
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
  return { ok: true, akunId: parsed.akunId };
}

export async function resetMasterAdminPassword(
  prisma: PrismaClient,
  email: string,
  passwordHash: string,
): Promise<boolean> {
  const normalized = normalizeMasterEmail(email);
  const resetKey = masterResetTokenKey(normalized);
  return prisma.$transaction(async (tx) => {
    const account = await tx.akun.findUnique({
      where: { email: normalized },
      select: { id: true, peran: true, aktif: true, passwordHash: true },
    });
    if (!account || account.peran !== "MASTER_ADMIN" || !account.aktif) return false;
    const updated = await tx.akun.updateMany({
      where: {
        id: account.id,
        email: normalized,
        peran: "MASTER_ADMIN",
        aktif: true,
        passwordHash: account.passwordHash,
      },
      data: { passwordHash, wajibGantiPassword: false },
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

export async function sendMasterResetEmail(params: {
  to: string;
  nama: string;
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
  const expiryLabel = params.expiresAt.toLocaleString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  });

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
    subject: "Kode Pemulihan Kata Sandi Master Admin - SIPUT PKBM LMS",
    text: [
      `Halo ${params.nama},`,
      "",
      "Kami menerima permintaan reset kata sandi untuk akun Master Admin SIPUT PKBM LMS Anda.",
      "",
      `Kode Pemulihan: ${formattedCode}`,
      `Berlaku hingga: ${expiryLabel} WIB (15 menit)`,
      "",
      "Masukkan kode tersebut pada halaman Login Master Admin -> Lupa Kata Sandi untuk membuat kata sandi baru.",
      "Jika Anda tidak merasa meminta reset ini, abaikan email ini. Kata sandi Anda tidak akan berubah.",
    ].join("\n"),
    html: `
      <div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#0f172a;color:#e2e8f0;border-radius:16px;">
        <p style="font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:#818cf8;font-weight:700;margin:0;">SIPUT PKBM / MASTER ADMIN</p>
        <h2 style="margin:8px 0 12px;color:#ffffff;font-size:20px;">Pemulihan Kata Sandi Master Admin</h2>
        <p style="font-size:14px;line-height:1.6;color:#cbd5e1;">Halo <strong>${params.nama.replace(/[<>&"]/g, "")}</strong>, gunakan kode pemulihan satu kali di bawah ini untuk mengatur ulang kata sandi Master Admin Anda:</p>
        <div style="margin:20px 0;padding:16px;text-align:center;background:#1e293b;border:1px solid #334155;border-radius:12px;">
          <span style="font-family:monospace;font-size:28px;font-weight:800;letter-spacing:0.18em;color:#ffffff;">${formattedCode}</span>
        </div>
        <p style="font-size:13px;color:#94a3b8;margin:0 0 12px;">Berlaku hingga <strong>${expiryLabel} WIB</strong> (15 menit) dan hanya dapat digunakan satu kali.</p>
        <p style="font-size:12px;color:#64748b;margin:0;">Jika Anda tidak meminta pemulihan ini, abaikan email ini. Kata sandi Anda tetap aman.</p>
      </div>
    `,
  });

  return { configured: true, sent: true };
}
