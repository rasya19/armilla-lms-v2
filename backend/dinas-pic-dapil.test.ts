import { strict as assert } from "node:assert";
import { once } from "node:events";
import { test } from "node:test";
import express from "express";
import {
  normalizeKabupatenInfo,
  sameRegion,
  schoolMatchesDinasScope,
  schoolMatchesKabupaten,
  type DinasContext,
} from "./dinas-routes.js";

test("region normalization matches Kab./Kabupaten/plain variants while isolating Kota vs Kabupaten and different regions", () => {
  assert.equal(sameRegion("Kabupaten Kuningan", "Kab. Kuningan"), true);
  assert.equal(sameRegion("Kabupaten Kuningan", "KAB. KUNINGAN"), true);
  assert.equal(sameRegion("Kabupaten Kuningan", "Kuningan"), true);
  assert.equal(sameRegion("Kabupaten Kuningan", "Kec. Ciawigebang, Kab. Kuningan, Jawa Barat"), true);
  assert.equal(sameRegion("Kabupaten Bandung", "Kota Bandung"), false);
  assert.equal(sameRegion("Kabupaten Bandung", "Kabupaten Bandung Barat"), false);
  assert.equal(sameRegion("Kabupaten Kuningan", "Kabupaten Cirebon"), false);
  assert.deepEqual(normalizeKabupatenInfo("Kab. Kuningan"), { kind: "kab", core: "kuningan" });

  // Matches when regencyName is set even if kabupatenKota is null or different format
  assert.equal(
    schoolMatchesKabupaten({ kabupatenKota: null, regencyName: "Kab. Kuningan" }, "Kabupaten Kuningan"),
    true,
  );
  assert.equal(
    schoolMatchesKabupaten({ kabupatenKota: "Kab. Cirebon", regencyName: "Kab. Cirebon" }, "Kabupaten Kuningan"),
    false,
  );
});

test("Kabid sees all PKBM in kabupaten while PIC Dapil is strictly isolated per kabupaten and kecamatan", async () => {
  process.env.DATABASE_URL = "postgresql://test:test@127.0.0.1:5432/test";
  process.env.NODE_ENV = "test";
  const { prisma } = await import("./db.js");
  const { dinasRoutes } = await import("./dinas-routes.js");

  const schools = [
    {
      id: "pkbm-kng-1",
      nama: "PKBM Harapan Kuningan",
      npsn: "P2020001",
      slug: "harapankuningan",
      plan: "pro",
      status: "ACTIVE",
      expiresAt: null,
      kabupatenKota: "Kabupaten Kuningan",
      regencyId: "32.08",
      regencyName: "Kab. Kuningan",
      districtId: "32.08.09",
      districtName: "Kuningan",
      alamatSekolah: "Jl. Siliwangi No. 1",
      izinVervalDinas: true,
      penerimaBosp: true,
      tanggalCutOffDapodik: null,
      totalSiswaDapodik: 0,
    },
    {
      id: "pkbm-kng-2",
      nama: "PKBM Ciawigebang Mandiri",
      npsn: "P2020002",
      slug: "ciawigebang",
      plan: "reguler",
      status: "ACTIVE",
      expiresAt: null,
      kabupatenKota: "Kab. Kuningan",
      regencyId: "32.08",
      regencyName: "Kab. Kuningan",
      districtId: "32.08.06",
      districtName: "Ciawigebang",
      alamatSekolah: "Jl. Raya Ciawigebang",
      izinVervalDinas: true,
      penerimaBosp: true,
      tanggalCutOffDapodik: null,
      totalSiswaDapodik: 0,
    },
    {
      id: "pkbm-crb-1",
      nama: "PKBM Cirebon Jaya",
      npsn: "P2020003",
      slug: "cirebonjaya",
      plan: "pro",
      status: "ACTIVE",
      expiresAt: null,
      kabupatenKota: "Kab. Cirebon",
      regencyId: "32.09",
      regencyName: "Kab. Cirebon",
      districtId: "32.09.01",
      districtName: "Waled",
      alamatSekolah: "Jl. Waled",
      izinVervalDinas: true,
      penerimaBosp: true,
      tanggalCutOffDapodik: null,
      totalSiswaDapodik: 0,
    },
  ];

  Object.defineProperty(prisma.sekolah, "findMany", {
    configurable: true,
    value: async () => schools.map((s) => ({ ...s })),
  });
  Object.defineProperty(prisma.sekolah, "findUnique", {
    configurable: true,
    value: async ({ where }: { where: { id?: string } }) => {
      const found = schools.find((s) => s.id === where.id);
      return found ? { ...found } : null;
    },
  });
  Object.defineProperty(prisma.siswa, "findMany", {
    configurable: true,
    value: async () => [],
  });
  Object.defineProperty(prisma.kelas, "findMany", {
    configurable: true,
    value: async () => [],
  });

  const contexts: Record<string, DinasContext> = {
    kabid_kng: {
      akunId: "kabid-kng",
      nama: "Kabid Kuningan",
      email: "kabid.kuningan@dinas.siput.id",
      peran: "DINAS",
      wilayahKabupaten: "Kabupaten Kuningan",
      isSuperAdmin: false,
      level: "KABID",
      dapilNama: null,
      kecamatanList: [],
    },
    pic_dapil1: {
      akunId: "pic-1",
      nama: "PIC Dapil 1",
      email: "pic.dapil1.kuningan@dinas.siput.id",
      peran: "DINAS",
      wilayahKabupaten: "Kabupaten Kuningan",
      isSuperAdmin: false,
      level: "PIC_DAPIL",
      dapilNama: "Dapil 1",
      kecamatanList: ["Kuningan", "Cigugur"],
    },
    pic_dapil2: {
      akunId: "pic-2",
      nama: "PIC Dapil 2",
      email: "pic.dapil2.kuningan@dinas.siput.id",
      peran: "DINAS",
      wilayahKabupaten: "Kabupaten Kuningan",
      isSuperAdmin: false,
      level: "PIC_DAPIL",
      dapilNama: "Dapil 2",
      kecamatanList: ["Ciawigebang", "Cidahu"],
    },
    kabid_crb: {
      akunId: "kabid-crb",
      nama: "Kabid Cirebon",
      email: "kabid.cirebon@dinas.siput.id",
      peran: "DINAS",
      wilayahKabupaten: "Kabupaten Cirebon",
      isSuperAdmin: false,
      level: "KABID",
      dapilNama: null,
      kecamatanList: [],
    },
  };

  assert.equal(schoolMatchesDinasScope(schools[0], contexts.kabid_kng), true);
  assert.equal(schoolMatchesDinasScope(schools[1], contexts.kabid_kng), true);
  assert.equal(schoolMatchesDinasScope(schools[2], contexts.kabid_kng), false);
  assert.equal(schoolMatchesDinasScope(schools[0], contexts.pic_dapil1), true);
  assert.equal(schoolMatchesDinasScope(schools[1], contexts.pic_dapil1), false);
  assert.equal(schoolMatchesDinasScope(schools[1], contexts.pic_dapil2), true);
  assert.equal(schoolMatchesDinasScope(schools[0], contexts.pic_dapil2), false);

  const app = express();
  app.use(express.json());
  app.use(
    "/api/dinas",
    dinasRoutes(async (req) => contexts[req.get("x-role") ?? "kabid_kng"] ?? null),
  );

  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}/api/dinas`;

  try {
    // Kabid Kuningan sees BOTH Kuningan PKBM (Kabupaten Kuningan & Kab. Kuningan), NOT Cirebon
    const kabidRes = await (await fetch(`${base}/ringkasan`, { headers: { "x-role": "kabid_kng" } })).json() as {
      pkbm: Array<{ id: string; districtName: string | null }>;
    };
    assert.deepEqual(kabidRes.pkbm.map((p) => p.id), ["pkbm-kng-1", "pkbm-kng-2"]);

    // PIC Dapil 1 sees ONLY pkbm-kng-1 (Kuningan)
    const dapil1Res = await (await fetch(`${base}/ringkasan`, { headers: { "x-role": "pic_dapil1" } })).json() as {
      pkbm: Array<{ id: string }>;
    };
    assert.deepEqual(dapil1Res.pkbm.map((p) => p.id), ["pkbm-kng-1"]);

    // PIC Dapil 2 sees ONLY pkbm-kng-2 (Ciawigebang)
    const dapil2Res = await (await fetch(`${base}/ringkasan`, { headers: { "x-role": "pic_dapil2" } })).json() as {
      pkbm: Array<{ id: string }>;
    };
    assert.deepEqual(dapil2Res.pkbm.map((p) => p.id), ["pkbm-kng-2"]);

    // Kabid Cirebon sees ONLY pkbm-crb-1
    const crbRes = await (await fetch(`${base}/ringkasan`, { headers: { "x-role": "kabid_crb" } })).json() as {
      pkbm: Array<{ id: string }>;
    };
    assert.deepEqual(crbRes.pkbm.map((p) => p.id), ["pkbm-crb-1"]);

    // Isolation on drill-down: PIC Dapil 1 cannot open Dapil 2 PKBM or Cirebon PKBM
    assert.equal((await fetch(`${base}/pkbm/pkbm-kng-1/siswa`, { headers: { "x-role": "pic_dapil1" } })).status, 200);
    assert.equal((await fetch(`${base}/pkbm/pkbm-kng-2/siswa`, { headers: { "x-role": "pic_dapil1" } })).status, 403);
    assert.equal((await fetch(`${base}/pkbm/pkbm-crb-1/siswa`, { headers: { "x-role": "pic_dapil1" } })).status, 403);

    // PIC Dapil cannot access PIC Dapil management endpoint (403)
    assert.equal((await fetch(`${base}/pic-dapil`, { headers: { "x-role": "pic_dapil1" } })).status, 403);
  } finally {
    server.close();
    await once(server, "close");
  }
});
