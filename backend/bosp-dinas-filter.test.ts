import { strict as assert } from "node:assert";
import { once } from "node:events";
import { test } from "node:test";
import express from "express";

type MockSchool = {
  id: string;
  nama: string;
  npsn: string;
  slug: string;
  plan: string;
  status: string;
  expiresAt: Date | null;
  kabupatenKota: string;
  izinVervalDinas: boolean;
  penerimaBosp: boolean;
  tanggalCutOffDapodik: Date | null;
  alamatSekolah: string | null;
  namaKepalaSekolah: string | null;
  namaOperatorDapodik: string | null;
  totalSiswaDapodik: number;
};

type MockStudent = {
  id: string;
  sekolahId: string;
  nisn: string;
  nama: string;
  kelasId: string | null;
  telepon: string | null;
  status: string;
  nik: string | null;
  noKk: string | null;
  tempatLahir: string | null;
  tanggalLahir: Date | null;
  jenisKelamin: string | null;
  jenjang: string | null;
  tanggalMasuk: Date | null;
  namaIbu: string | null;
  namaIbuKandung: string | null;
  alamatLengkap: string | null;
  desaKelurahan: string | null;
  kecamatan: string | null;
  sekolahAsal: string | null;
  npsnAsal: string | null;
  nomorIjazahTerakhir: string | null;
  sumberDapodik: boolean;
  urlKk: string | null;
  urlAktaKtp: string | null;
  urlIjazah: string | null;
  urlSuratPindah: string | null;
  urlFotoIjazah: string | null;
  statusVerval: string;
  catatanVerval: string | null;
  statusVervalDinas: string;
  catatanDinas: string | null;
  calonPenerimaBosp: boolean;
};

function makeStudent(index: number, sekolahId: string, calonPenerimaBosp: boolean): MockStudent {
  const num = String(index).padStart(2, "0");
  return {
    id: `siswa-${num}`,
    sekolahId,
    nisn: `00998877${num}`,
    nama: `Warga Belajar ${num}`,
    kelasId: "kelas-c",
    telepon: null,
    status: "Aktif",
    nik: `32010101010100${num}`,
    noKk: `32010102020200${num}`,
    tempatLahir: "Bandung",
    tanggalLahir: new Date("2005-05-01T00:00:00Z"),
    jenisKelamin: "L",
    jenjang: "Paket C",
    tanggalMasuk: new Date("2025-07-15T00:00:00Z"),
    namaIbu: "Ibu Test",
    namaIbuKandung: "Ibu Test",
    alamatLengkap: "Jl. Pendidikan No. 1",
    desaKelurahan: "Cibeunying",
    kecamatan: "Cimenyan",
    sekolahAsal: "SMPN 1",
    npsnAsal: "20201111",
    nomorIjazahTerakhir: `DN-${num}`,
    sumberDapodik: true,
    urlKk: "https://example.com/kk.jpg",
    urlAktaKtp: "https://example.com/akta.jpg",
    urlIjazah: "https://example.com/ijazah.jpg",
    urlSuratPindah: null,
    urlFotoIjazah: null,
    statusVerval: "TERVERIFIKASI_PKBM",
    catatanVerval: null,
    statusVervalDinas: "MENUNGGU_DINAS",
    catatanDinas: null,
    calonPenerimaBosp,
  };
}

test("BOSP eligibility filters Dashboard Dinas at both per-student (7 of 10) and school-level (Bukan Penerima BOSP)", async () => {
  process.env.DATABASE_URL = "postgresql://test:test@127.0.0.1:5432/test";
  process.env.NODE_ENV = "test";
  const { prisma } = await import("./db.js");
  const { dinasRoutes } = await import("./dinas-routes.js");
  const { vervalRoutes } = await import("./verval-routes.js");

  const school: MockSchool = {
    id: "pkbm-bosp-1",
    nama: "PKBM Harapan BOSP",
    npsn: "P9988112",
    slug: "pkbm-harapan-bosp",
    plan: "pro",
    status: "ACTIVE",
    expiresAt: null,
    kabupatenKota: "Kabupaten Bandung",
    izinVervalDinas: true,
    penerimaBosp: true,
    tanggalCutOffDapodik: new Date("2025-08-31T00:00:00Z"),
    alamatSekolah: "Jl. Cimenyan No. 10",
    namaKepalaSekolah: "Kepala PKBM",
    namaOperatorDapodik: "Operator PKBM",
    totalSiswaDapodik: 10,
  };

  // 10 active students: 7 calon penerima BOSP (01..07), 3 bukan penerima (08..10)
  const students: MockStudent[] = Array.from({ length: 10 }, (_, idx) =>
    makeStudent(idx + 1, school.id, idx < 7),
  );

  const filterStudents = (where: Record<string, unknown> = {}) =>
    students.filter((st) => {
      if (typeof where.id === "string" && st.id !== where.id) return false;
      if (typeof where.sekolahId === "string" && st.sekolahId !== where.sekolahId) return false;
      if (
        where.sekolahId &&
        typeof where.sekolahId === "object" &&
        Array.isArray((where.sekolahId as { in?: string[] }).in) &&
        !(where.sekolahId as { in: string[] }).in.includes(st.sekolahId)
      ) {
        return false;
      }
      if (typeof where.status === "string" && st.status !== where.status) return false;
      if (typeof where.calonPenerimaBosp === "boolean" && st.calonPenerimaBosp !== where.calonPenerimaBosp) {
        return false;
      }
      return true;
    });

  Object.defineProperty(prisma.sekolah, "findMany", {
    configurable: true,
    value: async ({ where }: { where?: Record<string, unknown> }) => {
      if (where?.izinVervalDinas === true && !school.izinVervalDinas) return [];
      if (where?.penerimaBosp === true && !school.penerimaBosp) return [];
      return [{ ...school }];
    },
  });
  Object.defineProperty(prisma.sekolah, "findUnique", {
    configurable: true,
    value: async ({ where }: { where: { id?: string } }) => (where.id === school.id ? { ...school } : null),
  });
  Object.defineProperty(prisma.sekolah, "update", {
    configurable: true,
    value: async ({ data }: { data: Record<string, unknown> }) => {
      Object.assign(school, data);
      return { ...school };
    },
  });
  Object.defineProperty(prisma.kelas, "findMany", {
    configurable: true,
    value: async () => [{ id: "kelas-c", nama: "Paket C Kelas 12" }],
  });
  Object.defineProperty(prisma.siswa, "findMany", {
    configurable: true,
    value: async ({ where }: { where?: Record<string, unknown> }) => filterStudents(where),
  });
  Object.defineProperty(prisma.siswa, "count", {
    configurable: true,
    value: async ({ where }: { where?: Record<string, unknown> }) => filterStudents(where).length,
  });
  Object.defineProperty(prisma.siswa, "findFirst", {
    configurable: true,
    value: async ({ where }: { where?: Record<string, unknown> }) => filterStudents(where)[0] ?? null,
  });
  Object.defineProperty(prisma.siswa, "findUnique", {
    configurable: true,
    value: async ({ where }: { where: { id?: string } }) => {
      const found = students.find((s) => s.id === where.id);
      if (!found) return null;
      return {
        ...found,
        sekolah: { ...school },
      };
    },
  });
  Object.defineProperty(prisma.siswa, "updateMany", {
    configurable: true,
    value: async ({ where, data }: { where: { id?: string; sekolahId?: string }; data: Record<string, unknown> }) => {
      let count = 0;
      for (const st of students) {
        if ((!where.id || st.id === where.id) && (!where.sekolahId || st.sekolahId === where.sekolahId)) {
          Object.assign(st, data);
          count += 1;
        }
      }
      return { count };
    },
  });
  Object.defineProperty(prisma.siswa, "update", {
    configurable: true,
    value: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
      const found = students.find((s) => s.id === where.id);
      if (!found) throw new Error("not found");
      Object.assign(found, data);
      return { ...found };
    },
  });

  let activeVervalRole: "ADMIN" | "SISWA" = "ADMIN";

  const app = express();
  app.use(express.json());
  app.use(
    "/api/dinas",
    dinasRoutes(async () => ({
      akunId: "dinas-1",
      nama: "Petugas Dinas Bandung",
      email: "dinas@bandung.go.id",
      peran: "DINAS",
      wilayahKabupaten: "Kabupaten Bandung",
      isSuperAdmin: false,
    })),
  );
  app.use(
    "/api/verval",
    vervalRoutes(async () => ({
      role: activeVervalRole,
      sekolahId: school.id,
      siswaId: activeVervalRole === "SISWA" ? "siswa-01" : null,
      akunId: activeVervalRole === "ADMIN" ? "admin-1" : null,
    })),
  );

  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const base = `http://127.0.0.1:${address.port}`;

    // 1. With 10 students (7 calon, 3 bukan penerima), Dashboard Dinas only sees the 7 candidates
    const ringkasanRes = await fetch(`${base}/api/dinas/ringkasan`);
    assert.equal(ringkasanRes.status, 200);
    const ringkasan = (await ringkasanRes.json()) as {
      kpi: { totalPkbm: number; totalWargaBelajar: number; totalDapodik: number };
      pkbm: Array<{ id: string; totalSiswa: number; totalDapodik: number }>;
    };
    assert.equal(ringkasan.kpi.totalPkbm, 1);
    assert.equal(ringkasan.kpi.totalWargaBelajar, 7);
    assert.equal(ringkasan.kpi.totalDapodik, 7);
    assert.equal(ringkasan.pkbm.length, 1);
    assert.equal(ringkasan.pkbm[0].totalSiswa, 7);

    // 2. Drill-down student list returns only the 7 candidates
    const siswaRes = await fetch(`${base}/api/dinas/pkbm/${school.id}/siswa`);
    assert.equal(siswaRes.status, 200);
    const siswaBody = (await siswaRes.json()) as { siswa: Array<{ id: string }> };
    assert.equal(siswaBody.siswa.length, 7);
    assert.equal(siswaBody.siswa.some((r) => r.id === "siswa-08" || r.id === "siswa-09" || r.id === "siswa-10"), false);

    // 3. Dinas cannot verify a student marked Bukan Penerima BOSP (404), but can verify a candidate (200)
    const verifyExcluded = await fetch(`${base}/api/dinas/siswa/siswa-08/verval`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ statusVervalDinas: "LOLOS_VERVAL" }),
    });
    assert.equal(verifyExcluded.status, 404);

    const verifyCandidate = await fetch(`${base}/api/dinas/siswa/siswa-01/verval`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ statusVervalDinas: "LOLOS_VERVAL" }),
    });
    assert.equal(verifyCandidate.status, 200);

    // 4. RBAC: SISWA cannot alter calonPenerimaBosp (403); ADMIN can mark another student as Bukan Penerima
    activeVervalRole = "SISWA";
    const siswaTamper = await fetch(`${base}/api/verval/siswa/siswa-01`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ calonPenerimaBosp: false }),
    });
    assert.equal(siswaTamper.status, 403);

    activeVervalRole = "ADMIN";
    const adminExclude = await fetch(`${base}/api/verval/siswa/siswa-07`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ calonPenerimaBosp: false }),
    });
    assert.equal(adminExclude.status, 200);

    const ringkasanAfterExclude = (await (await fetch(`${base}/api/dinas/ringkasan`)).json()) as {
      kpi: { totalWargaBelajar: number };
    };
    assert.equal(ringkasanAfterExclude.kpi.totalWargaBelajar, 6);

    // 5. School sets itself to Bukan Penerima BOSP -> zero schools and zero students visible in Dashboard Dinas
    const disableSchoolBosp = await fetch(`${base}/api/verval/pengaturan-sekolah`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ penerimaBosp: false }),
    });
    assert.equal(disableSchoolBosp.status, 200);

    const ringkasanHidden = (await (await fetch(`${base}/api/dinas/ringkasan`)).json()) as {
      kpi: { totalPkbm: number; totalWargaBelajar: number };
      pkbm: unknown[];
    };
    assert.equal(ringkasanHidden.kpi.totalPkbm, 0);
    assert.equal(ringkasanHidden.kpi.totalWargaBelajar, 0);
    assert.equal(ringkasanHidden.pkbm.length, 0);

    const drilldownHidden = await fetch(`${base}/api/dinas/pkbm/${school.id}/siswa`);
    assert.equal(drilldownHidden.status, 404);

    const verifyHiddenSchoolStudent = await fetch(`${base}/api/dinas/siswa/siswa-01/verval`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ statusVervalDinas: "LOLOS_VERVAL" }),
    });
    assert.equal(verifyHiddenSchoolStudent.status, 404);
  } finally {
    server.close();
    await once(server, "close");
  }
});
