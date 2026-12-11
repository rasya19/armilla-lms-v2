import { strict as assert } from "node:assert";
import { once } from "node:events";
import { test } from "node:test";
import express from "express";

test("CBT anti-cheat enforces CbtPengaturan batasToleransiKeluarTab, locks after limit, resists refresh bypass, and supports proctor unlock", async () => {
  process.env.DATABASE_URL = "postgresql://test:test@127.0.0.1:5432/test";
  const { prisma, pool, loginPool } = await import("./db.js");
  const { examRoutes } = await import("./exam-routes.js");
  const { tahap2CbtRoutes } = await import("./cbt-routes.js");

  let configuredTolerance = 3;
  type AttemptRow = {
    id: string;
    ujianId: string;
    siswaId: string;
    status: string;
    tabViolations: number;
    dimulaiPada: Date;
    dikumpulkanPada: Date | null;
    nilai: number | null;
  };
  let attempt: AttemptRow | null = null;
  const savedAnswers: Array<{ soalId: string; opsiId: string | null; jawabanEsai: string | null }> = [];

  const options = [
    { id: "oa", kode: "A", teks: "Benar", benar: true },
    { id: "ob", kode: "B", teks: "Salah", benar: false },
  ];
  const examRow = {
    id: "ujian-ac",
    sekolahId: "school-a",
    kelasId: "kelas-1",
    guruId: "guru-1",
    mapelId: "mapel-1",
    judul: "UAS Matematika",
    mulai: new Date(Date.now() - 60_000),
    selesai: new Date(Date.now() + 3_600_000),
    durasiMenit: 60,
    tokenKode: null,
    tampilNilai: true,
    soal: [{ id: "q1", urutan: 1, tipe: "PG", teks: "2 + 2 = ?", opsi: options }],
  };

  Object.defineProperty(prisma.sekolah, "findUnique", {
    configurable: true,
    value: async () => ({ plan: "pro" }),
  });
  Object.defineProperty(prisma.cbtPengaturan, "findUnique", {
    configurable: true,
    value: async () => ({ batasToleransiKeluarTab: configuredTolerance }),
  });
  Object.defineProperty(prisma.kelas, "findMany", {
    configurable: true,
    value: async () => [],
  });
  Object.defineProperty(prisma.mapel, "findMany", {
    configurable: true,
    value: async () => [],
  });
  Object.defineProperty(prisma.jadwalPelajaran, "findMany", {
    configurable: true,
    value: async () => [],
  });

  const findExam = async ({ where }: { where: { id?: string; sekolahId?: string } }) => {
    if (where.id === examRow.id && where.sekolahId === examRow.sekolahId) return examRow;
    return null;
  };

  Object.defineProperty(prisma.ujian, "findFirst", { configurable: true, value: findExam });
  Object.defineProperty(prisma.percobaanUjian, "findUnique", {
    configurable: true,
    value: async () => (attempt ? { ...attempt } : null),
  });
  Object.defineProperty(prisma.percobaanUjian, "update", {
    configurable: true,
    value: async ({ data }: { data: Partial<AttemptRow> }) => {
      assert.ok(attempt);
      Object.assign(attempt, data);
      return { ...attempt };
    },
  });

  Object.defineProperty(prisma, "$transaction", {
    configurable: true,
    value: async (fn: (tx: object) => Promise<unknown>) =>
      fn({
        $queryRaw: async () => [{ id: "siswa-1" }],
        ujian: { findFirst: findExam },
        percobaanUjian: {
          findUnique: async () => (attempt ? { ...attempt } : null),
          create: async () => {
            attempt = {
              id: "attempt-1",
              ujianId: examRow.id,
              siswaId: "siswa-1",
              status: "SEDANG_MENGERJAKAN",
              tabViolations: 0,
              dimulaiPada: new Date(),
              dikumpulkanPada: null,
              nilai: null,
            };
            return { ...attempt };
          },
          update: async ({ data }: { data: Partial<AttemptRow> }) => {
            assert.ok(attempt);
            Object.assign(attempt, data);
            return { ...attempt };
          },
        },
        jawabanUjian: {
          createMany: async ({ data }: { data: Array<{ soalId: string; opsiId: string | null; jawabanEsai: string | null }> }) => {
            savedAnswers.push(...data);
            return { count: data.length };
          },
        },
      }),
  });

  const app = express().use(express.json());
  app.use(
    "/api/lms/ujian",
    examRoutes(
      async (req) => {
        if (req.get("x-role") === "SISWA") {
          return { sekolahId: "school-a", peran: "SISWA", guruId: null, siswaId: "siswa-1", kelasId: "kelas-1" };
        }
        return null;
      },
      () => new Date(),
    ),
  );
  app.use(
    "/api/sekolah",
    tahap2CbtRoutes(async (req) => {
      const role = req.get("x-role");
      if (role === "ADMIN") return { sekolahId: "school-a", nama: "Admin", peran: "ADMIN" };
      if (role === "GURU_OTHER") return { sekolahId: "school-a", nama: "Guru Lain", peran: "GURU", guruId: "guru-other" };
      return null;
    }),
  );

  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const base = `http://127.0.0.1:${address.port}`;
    const call = (path: string, method: string, role?: string, body?: object) =>
      fetch(base + path, {
        method,
        headers: { ...(role ? { "x-role": role } : {}), "content-type": "application/json" },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });

    // 1. Start exam: returns antiCheat policy from CbtPengaturan (tolerance = 3)
    const startRes = await call("/api/lms/ujian/ujian-ac/mulai", "POST", "SISWA", {});
    assert.equal(startRes.status, 200);
    const startBody = (await startRes.json()) as {
      antiCheat: { batasToleransiKeluarTab: number; tabViolations: number; sisaToleransi: number; terkunci: boolean };
    };
    assert.deepEqual(startBody.antiCheat, {
      batasToleransiKeluarTab: 3,
      tabViolations: 0,
      sisaToleransi: 3,
      terkunci: false,
      status: "SEDANG_MENGERJAKAN",
    });

    // 2. Tab switches 1, 2, 3 -> warning only, still unlocked
    for (let i = 1; i <= 3; i++) {
      const vRes = await call("/api/lms/ujian/ujian-ac/pelanggaran", "POST", "SISWA", { alasan: "PINDAH_TAB" });
      assert.equal(vRes.status, 200);
      const vBody = (await vRes.json()) as { tabViolations: number; sisaToleransi: number; terkunci: boolean };
      assert.equal(vBody.tabViolations, i);
      assert.equal(vBody.sisaToleransi, 3 - i);
      assert.equal(vBody.terkunci, false);
    }

    // 3. 4th tab switch (> 3) -> immediately LOCKS session
    const lockRes = await call("/api/lms/ujian/ujian-ac/pelanggaran", "POST", "SISWA", { alasan: "PINDAH_TAB" });
    assert.equal(lockRes.status, 200);
    const lockBody = (await lockRes.json()) as { tabViolations: number; terkunci: boolean; status: string };
    assert.equal(lockBody.tabViolations, 4);
    assert.equal(lockBody.terkunci, true);
    assert.equal(lockBody.status, "TERKUNCI");

    // 4. Refresh / re-enter /mulai cannot bypass lock
    const resumeRes = await call("/api/lms/ujian/ujian-ac/mulai", "POST", "SISWA", {});
    assert.equal(resumeRes.status, 200);
    const resumeBody = (await resumeRes.json()) as { antiCheat: { terkunci: boolean; tabViolations: number } };
    assert.equal(resumeBody.antiCheat.terkunci, true);
    assert.equal(resumeBody.antiCheat.tabViolations, 4);

    // 5. Unauthorized teacher cannot unlock; Admin unlocks flexibly without wiping attempt
    const forbiddenUnlock = await call("/api/sekolah/cbt/ujian/ujian-ac/buka-kunci-peserta", "POST", "GURU_OTHER", { siswaId: "siswa-1" });
    assert.equal(forbiddenUnlock.status, 403);

    const adminUnlock = await call("/api/sekolah/cbt/ujian/ujian-ac/buka-kunci-peserta", "POST", "ADMIN", { siswaId: "siswa-1" });
    assert.equal(adminUnlock.status, 200);

    const statusRes = await call("/api/lms/ujian/ujian-ac/status-sesi", "GET", "SISWA");
    assert.equal(statusRes.status, 200);
    const statusBody = (await statusRes.json()) as { terkunci: boolean; tabViolations: number; status: string };
    assert.equal(statusBody.terkunci, false);
    assert.equal(statusBody.tabViolations, 0);
    assert.equal(statusBody.status, "SEDANG_MENGERJAKAN");

    // 6. Strict setting (batasToleransiKeluarTab = 0): locks on 1st tab switch
    configuredTolerance = 0;
    const strictLock = await call("/api/lms/ujian/ujian-ac/pelanggaran", "POST", "SISWA", { alasan: "PINDAH_TAB" });
    assert.equal(strictLock.status, 200);
    const strictBody = (await strictLock.json()) as { tabViolations: number; batasToleransiKeluarTab: number; terkunci: boolean };
    assert.equal(strictBody.batasToleransiKeluarTab, 0);
    assert.equal(strictBody.tabViolations, 1);
    assert.equal(strictBody.terkunci, true);

    // 7. Student can still finalize & submit saved draft from lock screen
    const submitRes = await call("/api/lms/ujian/ujian-ac/kumpulkan", "POST", "SISWA", { jawaban: { q1: "A" } });
    assert.equal(submitRes.status, 200);
    const submitBody = (await submitRes.json()) as { success: boolean; nilai: number };
    assert.equal(submitBody.success, true);
    assert.equal(submitBody.nilai, 100);
  } finally {
    server.close();
    await once(server, "close");
    await prisma.$disconnect();
    await pool.end();
    await loginPool.end();
  }
});
