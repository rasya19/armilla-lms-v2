import { createInterface } from "readline/promises";
import { stdin, stdout } from "process";
import { prisma, pool, loginPool } from "./db.js";
import { hashPassword, isValidPasswordLength } from "./password.js";
import { readPassword } from "./read-password.js";
import { isValidEmailFormat, normalizeMasterEmail, resetMasterAdminPassword } from "./reset-master-password.js";

async function main() {
  if (!stdin.isTTY) throw new Error("Gunakan terminal interaktif.");
  const rl = createInterface({ input: stdin, output: stdout });
  let email: string;
  let confirmation: string;
  try {
    const presetEmail = process.env.MASTER_ADMIN_EMAIL?.trim();
    email = normalizeMasterEmail(presetEmail || await rl.question("Email Master Admin yang terdaftar: "));
    if (!isValidEmailFormat(email)) throw new Error("Email tidak valid.");
    console.log("PERHATIAN: Perintah ini akan mengubah password Master Admin di database yang dikonfigurasi (DATABASE_URL) dan mencabut semua sesi aktif.");
    confirmation = (await rl.question(`Ketik RESET untuk mereset password ${email}: `)).trim();
  } finally {
    rl.close();
  }
  if (confirmation !== "RESET") throw new Error("Reset dibatalkan.");
  const password = await readPassword();
  if (!isValidPasswordLength(password)) throw new Error("Kata sandi harus 6–1024 karakter.");
  if (password !== await readPassword()) throw new Error("Kata sandi tidak cocok.");
  if (!await resetMasterAdminPassword(prisma, email, await hashPassword(password))) {
    throw new Error("Akun Master Admin aktif tidak ditemukan atau berubah saat proses. Periksa email dan DATABASE_URL.");
  }
  console.log("Password Master Admin berhasil direset. Semua sesi sebelumnya telah dicabut.");
}

main().catch((error: unknown) => {
  console.error("Password Master Admin tidak direset:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
}).finally(async () => {
  await prisma.$disconnect();
  await Promise.all([pool.end(), loginPool.end()]);
});
