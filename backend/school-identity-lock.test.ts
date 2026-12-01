import { strict as assert } from "node:assert";
import { once } from "node:events";
import { test } from "node:test";
import express from "express";
import {
  detectLockedSchoolIdentityTampering,
  enforceNpsnInKopVisibleFields,
  SCHOOL_IDENTITY_LOCK_ERROR,
} from "./school-identity-lock.js";
import { parseTrialSignup } from "./trial-utils.js";

test("parseTrialSignup requires valid NPSN on registration and normalizes it once", () => {
  const missingNpsn = parseTrialSignup({
    namaSekolah: "PKBM Amanah",
    slug: "pkbm-amanah",
    namaKontak: "Admin Amanah",
    emailKontak: "admin@amanah.sch.id",
    teleponKontak: "081234567890",
    password: "password-aman",
  });
  assert.equal(missingNpsn.ok, false);

  const badNpsn = parseTrialSignup({
    namaSekolah: "PKBM Amanah",
    slug: "pkbm-amanah",
    npsn: "ABC123",
    namaKontak: "Admin Amanah",
    emailKontak: "admin@amanah.sch.id",
    teleponKontak: "081234567890",
    password: "password-aman",
  });
  assert.equal(badNpsn.ok, false);

  const valid = parseTrialSignup({
    namaSekolah: "  PKBM   Amanah  ",
    slug: "pkbm-amanah",
    npsn: "p9912345",
    namaKontak: "Admin Amanah",
    emailKontak: "admin@amanah.sch.id",
    teleponKontak: "081234567890",
    password: "password-aman",
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.data.namaSekolah, "PKBM Amanah");
    assert.equal(valid.data.npsn, "P9912345");
  }
});

test("detectLockedSchoolIdentityTampering blocks any attempt to alter school name or NPSN", () => {
  const locked = { nama: "PKBM Harapan Bangsa", npsn: "P9988776" };

  // Omitting locked fields or echoing exact values is allowed
  assert.equal(detectLockedSchoolIdentityTampering(locked, { alamatLengkap: "Jl. Merdeka No. 1" }), null);
  assert.equal(
    detectLockedSchoolIdentityTampering(locked, { nama: "PKBM Harapan Bangsa", npsn: "p9988776" }),
    null,
  );

  // Attempting to rename school or swap/blank NPSN is rejected
  assert.equal(
    detectLockedSchoolIdentityTampering(locked, { nama: "PKBM Sekolah Pinjaman" }),
    SCHOOL_IDENTITY_LOCK_ERROR,
  );
  assert.equal(
    detectLockedSchoolIdentityTampering(locked, { namaSekolah: "PKBM Lain" }),
    SCHOOL_IDENTITY_LOCK_ERROR,
  );
  assert.equal(
    detectLockedSchoolIdentityTampering(locked, { npsn: "P1122334" }),
    SCHOOL_IDENTITY_LOCK_ERROR,
  );
  assert.equal(
    detectLockedSchoolIdentityTampering(locked, { npsn: "" }),
    SCHOOL_IDENTITY_LOCK_ERROR,
  );
  assert.equal(
    detectLockedSchoolIdentityTampering(locked, { npsn: null }),
    SCHOOL_IDENTITY_LOCK_ERROR,
  );

  // Kop Surat visible fields always keep NPSN visible
  assert.equal(enforceNpsnInKopVisibleFields("yayasan,kontak"), "npsn,yayasan,kontak");
  assert.equal(enforceNpsnInKopVisibleFields(""), "npsn");
});

test("school identity, kop-surat, and verval routes return 403 when school admin tries to alter locked nama or npsn", async () => {
  process.env.DATABASE_URL = "postgresql://test:test@127.0.0.1:5432/test";
  process.env.NODE_ENV = "test";
  const { prisma } = await import("./db.js");
  const { schoolTierRoutes } = await import("./school-tier-routes.js");
  const { vervalRoutes } = await import("./verval-routes.js");

  const storedSchool = {
    id: "school-locked-1",
    nama: "PKBM Resmi Terdaftar",
    slug: "pkbm-resmi",
    npsn: "P9900112",
    status: "ACTIVE" as const,
    plan: "pro",
    expiresAt: null,
    themeKey: "ocean",
    alamatSekolah: "Jl. Lama No. 1",
    kabupatenKota: "Kabupaten Bandung",
    izinVervalDinas: true,
    tanggalCutOffDapodik: null,
    namaKepalaSekolah: "Ketua Lama",
    namaOperatorDapodik: "Operator Lama",
    totalSiswaDapodik: 0,
    adminPhone: "081200001111",
  };

  let lastSekolahUpdateData: Record<string, unknown> | null = null;

  Object.defineProperty(prisma.sekolah, "findUnique", {
    configurable: true,
    value: async ({ where }: { where: { id?: string } }) =>
      where.id === storedSchool.id ? { ...storedSchool } : null,
  });
  Object.defineProperty(prisma.sekolah, "update", {
    configurable: true,
    value: async ({ data }: { data: Record<string, unknown> }) => {
      lastSekolahUpdateData = data;
      Object.assign(storedSchool, data);
      return { ...storedSchool };
    },
  });
  Object.defineProperty(prisma.websiteSettings, "findUnique", {
    configurable: true,
    value: async () => null,
  });
  Object.defineProperty(prisma.websiteSettings, "upsert", {
    configurable: true,
    value: async ({ create }: { create: Record<string, unknown> }) => create,
  });
  Object.defineProperty(prisma.platformSetting, "findUnique", {
    configurable: true,
    value: async () => null,
  });
  Object.defineProperty(prisma.platformSetting, "upsert", {
    configurable: true,
    value: async ({ create }: { create: Record<string, unknown> }) => create,
  });

  const app = express();
  app.use(express.json());
  app.use("/api/sekolah", schoolTierRoutes(async () => storedSchool.id));
  app.use(
    "/api/verval",
    vervalRoutes(async () => ({
      role: "ADMIN",
      sekolahId: storedSchool.id,
      siswaId: null,
      akunId: "akun-admin-1",
    })),
  );

  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const base = `http://127.0.0.1:${address.port}`;

    // 1. Kop Surat rejects renaming school (403)
    const renameKop = await fetch(`${base}/api/sekolah/kop-surat`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nama: "PKBM Pinjaman", alamatLengkap: "Jl. Baru" }),
    });
    assert.equal(renameKop.status, 403);
    assert.equal(storedSchool.nama, "PKBM Resmi Terdaftar");

    // 2. Kop Surat rejects changing NPSN (403)
    const swapNpsnKop = await fetch(`${base}/api/sekolah/kop-surat`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ npsn: "P1111111", alamatLengkap: "Jl. Baru" }),
    });
    assert.equal(swapNpsnKop.status, 403);
    assert.equal(storedSchool.npsn, "P9900112");

    // 3. Kop Surat allows updating legitimate operational fields while keeping nama & npsn locked
    const okKop = await fetch(`${base}/api/sekolah/kop-surat`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        alamatLengkap: "Jl. Pendidikan No. 99",
        namaKetuaPkbm: "Ketua Baru",
        kopVisibleFields: "yayasan,kontak",
      }),
    });
    assert.equal(okKop.status, 200);
    assert.ok(lastSekolahUpdateData);
    assert.equal("nama" in lastSekolahUpdateData, false);
    assert.equal("npsn" in lastSekolahUpdateData, false);
    assert.equal(storedSchool.alamatSekolah, "Jl. Pendidikan No. 99");

    // 4. PATCH /api/sekolah/identitas rejects nama/npsn tampering (403)
    const tamperIdentitas = await fetch(`${base}/api/sekolah/identitas`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ primary_color: "#4f46e5", npsn: "20202020" }),
    });
    assert.equal(tamperIdentitas.status, 403);

    // 5. PATCH /api/verval/pengaturan-sekolah rejects nama/npsn tampering (403)
    const tamperVerval = await fetch(`${base}/api/verval/pengaturan-sekolah`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nama: "PKBM Orang Lain", alamatSekolah: "Jl. X" }),
    });
    assert.equal(tamperVerval.status, 403);
  } finally {
    server.close();
    await once(server, "close");
  }
});
