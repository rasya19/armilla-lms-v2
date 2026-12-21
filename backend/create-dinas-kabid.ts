import "dotenv/config";
import { prisma, pool, loginPool } from "./db.js";
import { hashPassword } from "./password.js";
import { writeDinasAccountScope } from "./dinas-routes.js";

/**
 * Buat atau perbarui akun contoh Kabid Dinas Pendidikan Kabupaten (default: Kabupaten Kuningan)
 * beserta opsional contoh 2 akun PIC Dapil agar alur isolasi Kabid vs PIC Dapil siap diuji.
 *
 * Penggunaan:
 *   npm run create:dinas-kabid
 *   DINAS_KABUPATEN="Kabupaten Kuningan" DINAS_KABID_EMAIL="kabid.kuningan@dinas.siput.id" DINAS_KABID_PASSWORD="..." npm run create:dinas-kabid
 */
async function main() {
  const wilayahKabupaten = (process.env.DINAS_KABUPATEN || "Kabupaten Kuningan").trim();
  const kabidEmail = (process.env.DINAS_KABID_EMAIL || "kabid.kuningan@dinas.siput.id").trim().toLowerCase();
  const kabidNama = (process.env.DINAS_KABID_NAME || `Kabid PAUD & Dikmas ${wilayahKabupaten}`).trim();
  const kabidPassword = (process.env.DINAS_KABID_PASSWORD || "KabidKuningan2026!").trim();
  const seedSamplePics = process.env.SEED_SAMPLE_PICS !== "false";

  const kabidHash = await hashPassword(kabidPassword);
  const kabid = await prisma.akun.upsert({
    where: { email: kabidEmail },
    create: {
      sekolahId: null,
      email: kabidEmail,
      nama: kabidNama,
      passwordHash: kabidHash,
      peran: "DINAS",
      wilayahKabupaten,
      aktif: true,
      wajibGantiPassword: false,
    },
    update: {
      nama: kabidNama,
      wilayahKabupaten,
      peran: "DINAS",
      aktif: true,
      passwordHash: kabidHash,
    },
    select: { id: true, nama: true, email: true, wilayahKabupaten: true },
  });

  await writeDinasAccountScope(kabid.id, {
    level: "KABID",
    dapilNama: null,
    kecamatanList: [],
    createdByAkunId: kabid.id,
  });

  console.log("Akun Kabid Dinas siap digunakan:");
  console.log(`  Nama     : ${kabid.nama}`);
  console.log(`  Email    : ${kabid.email}`);
  console.log(`  Password : ${kabidPassword}`);
  console.log(`  Wilayah  : ${kabid.wilayahKabupaten} (Akses penuh seluruh PKBM di kabupaten & kelola PIC Dapil)`);

  if (seedSamplePics && wilayahKabupaten.toLowerCase().includes("kuningan")) {
    const picPassword = (process.env.DINAS_PIC_PASSWORD || "PicDapil2026!").trim();
    const picHash = await hashPassword(picPassword);
    const samplePics = [
      {
        email: "pic.dapil1.kuningan@dinas.siput.id",
        nama: "PIC Verval Dapil 1 Kuningan",
        dapilNama: "Dapil 1",
        kecamatanList: ["Kuningan", "Cigugur", "Garawangi", "Sindangagung", "Ciniru", "Hantara"],
      },
      {
        email: "pic.dapil2.kuningan@dinas.siput.id",
        nama: "PIC Verval Dapil 2 Kuningan",
        dapilNama: "Dapil 2",
        kecamatanList: ["Ciawigebang", "Cidahu", "Kalimanggis", "Cibeureum", "Cibingbin", "Luragung"],
      },
    ];

    for (const pic of samplePics) {
      const acc = await prisma.akun.upsert({
        where: { email: pic.email },
        create: {
          sekolahId: null,
          email: pic.email,
          nama: pic.nama,
          passwordHash: picHash,
          peran: "DINAS",
          wilayahKabupaten,
          aktif: true,
          wajibGantiPassword: false,
        },
        update: {
          nama: pic.nama,
          wilayahKabupaten,
          peran: "DINAS",
          aktif: true,
          passwordHash: picHash,
        },
        select: { id: true, nama: true, email: true },
      });

      await writeDinasAccountScope(acc.id, {
        level: "PIC_DAPIL",
        dapilNama: pic.dapilNama,
        kecamatanList: pic.kecamatanList,
        createdByAkunId: kabid.id,
      });

      console.log(`  PIC ${pic.dapilNama}: ${acc.email} | Password: ${picPassword} | Kecamatan: ${pic.kecamatanList.join(", ")}`);
    }
  }
}

main()
  .catch((error) => {
    console.error("Gagal membuat akun Kabid Dinas:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
    await Promise.all([pool.end(), loginPool.end()]);
  });
