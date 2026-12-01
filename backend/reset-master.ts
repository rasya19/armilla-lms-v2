import { createInterface } from "readline/promises";
import { stdin, stdout } from "process";
import { prisma, pool, loginPool } from "./db.js";
import { hashPassword, isValidPasswordLength } from "./password.js";
import { readPassword } from "./read-password.js";
import { isValidEmailFormat, masterResetTokenKey, normalizeMasterEmail } from "./reset-master-password.js";

async function main() {
  if (!stdin.isTTY) throw new Error("Reset akun harus dijalankan di terminal interaktif.");
  const rl = createInterface({ input: stdin, output: stdout });
  let email: string;
  try {
    const presetEmail = process.env.MASTER_ADMIN_EMAIL?.trim();
    email = normalizeMasterEmail(presetEmail || await rl.question("Email master admin yang akan direset: "));
  } finally {
    rl.close();
  }
  if (!isValidEmailFormat(email)) throw new Error("Email tidak valid.");

  const existing = await prisma.akun.findUnique({
    where: { email },
    select: { id: true, email: true, peran: true, aktif: true },
  });
  if (!existing) {
    throw new Error(`Akun master admin dengan email ${email} tidak ditemukan di database.`);
  }
  if (existing.peran !== "MASTER_ADMIN") {
    const confirmRl = createInterface({ input: stdin, output: stdout });
    let answer = "";
    try {
      answer = (
        await confirmRl.question(
          `Akun ${email} saat ini memiliki peran ${existing.peran}. Ubah menjadi MASTER_ADMIN dan reset kata sandi? (y/N): `,
        )
      )
        .trim()
        .toLowerCase();
    } finally {
      confirmRl.close();
    }
    if (answer !== "y" && answer !== "ya") {
      throw new Error(`Dibatalkan. Akun ${email} tetap memiliki peran ${existing.peran}.`);
    }
  }

  console.log(`Mereset kata sandi akun master untuk ${email}.`);
  const password = await readPassword();
  if (!isValidPasswordLength(password)) throw new Error("Kata sandi harus 6–1024 karakter.");
  console.log("Konfirmasi kata sandi baru:");
  const confirmation = await readPassword();
  if (password !== confirmation) throw new Error("Kata sandi tidak cocok.");

  const passwordHash = await hashPassword(password);
  const resetKey = masterResetTokenKey(email);

  await prisma.$transaction(async (tx) => {
    await tx.akun.update({
      where: { id: existing.id },
      data: {
        passwordHash,
        peran: "MASTER_ADMIN",
        sekolahId: null,
        aktif: true,
        wajibGantiPassword: false,
      },
    });
    await tx.sesiAkun.updateMany({
      where: { akunId: existing.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (tx.platformSetting && typeof tx.platformSetting.deleteMany === "function") {
      await tx.platformSetting.deleteMany({ where: { key: resetKey } }).catch(() => undefined);
    }
  });

  console.log(`Kata sandi akun master admin (${email}) berhasil direset. Status master aktif dan semua sesi lama telah dicabut.`);
}

main().catch((error: unknown) => {
  console.error("Password Master Admin tidak direset:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
}).finally(async () => {
  await prisma.$disconnect();
  await Promise.all([pool.end(), loginPool.end()]);
});
