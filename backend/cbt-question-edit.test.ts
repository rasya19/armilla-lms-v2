import { strict as assert } from "node:assert";
import { once } from "node:events";
import { test } from "node:test";
import express from "express";

test("PATCH & DELETE /cbt/ujian/:id/soal/:soalId update options safely in-place and guard active exam answers", async () => {
  process.env.DATABASE_URL = "postgresql://test:test@127.0.0.1:5432/test";
  const { prisma, pool, loginPool } = await import("./db.js");
  const { tahap2CbtRoutes } = await import("./cbt-routes.js");

  type MockOption = { id: string; soalId: string; kode: string; teks: string; benar: boolean };
  type MockSoal = {
    id: string;
    ujianId: string;
    urutan: number;
    tipe: "PG" | "ESAI";
    teks: string;
    bobot: number;
    kunciEsai: string | null;
    pembahasan: string | null;
    opsi: MockOption[];
  };

  let mockSoal: MockSoal = {
    id: "soal-1",
    ujianId: "ujian-1",
    urutan: 1,
    tipe: "PG",
    teks: "Ibu kota Indonesia adalah?",
    bobot: 10,
    kunciEsai: null,
    pembahasan: null,
    opsi: [
      { id: "opt-a", soalId: "soal-1", kode: "A", teks: "Bandung", benar: false },
      { id: "opt-b", soalId: "soal-1", kode: "B", teks: "Jakarta", benar: true },
      { id: "opt-c", soalId: "soal-1", kode: "C", teks: "Surabaya", benar: false },
    ],
  };

  let jawabanForSoal = 0;
  let attemptsForUjian = 0;
  let referencedOptionIds = new Set<string>();
  const updatedOptionIds: string[] = [];
  const createdOptionCodes: string[] = [];
  const deletedOptionIds: string[] = [];

  Object.defineProperty(prisma.sekolah, "findUnique", {
    configurable: true,
    value: async () => ({ plan: "pro" }),
  });
  Object.defineProperty(prisma.ujian, "findFirst", {
    configurable: true,
    value: async ({ where }: { where: { id: string; sekolahId: string } }) => {
      if (where.id === "ujian-1" && where.sekolahId === "school-a") {
        return { id: "ujian-1", guruId: "teacher-a", kelasId: "class-a", mapelId: "mapel-a" };
      }
      return null;
    },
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
  Object.defineProperty(prisma.soalUjian, "findFirst", {
    configurable: true,
    value: async ({ where }: { where: { id: string; ujianId: string } }) => {
      if (where.id === mockSoal.id && where.ujianId === mockSoal.ujianId) {
        return { ...mockSoal, opsi: mockSoal.opsi.map((o) => ({ ...o })) };
      }
      return null;
    },
  });
  Object.defineProperty(prisma.jawabanUjian, "count", {
    configurable: true,
    value: async ({ where }: { where: { soalId?: string; opsiId?: { in: string[] } } }) => {
      if (where.opsiId?.in) {
        return where.opsiId.in.filter((id) => referencedOptionIds.has(id)).length;
      }
      return jawabanForSoal;
    },
  });
  Object.defineProperty(prisma.percobaanUjian, "count", {
    configurable: true,
    value: async () => attemptsForUjian,
  });

  const txClient = {
    opsiSoal: {
      update: async ({ where, data }: { where: { id: string }; data: { teks: string; benar: boolean } }) => {
        updatedOptionIds.push(where.id);
        mockSoal.opsi = mockSoal.opsi.map((o) => (o.id === where.id ? { ...o, ...data } : o));
        return mockSoal.opsi.find((o) => o.id === where.id);
      },
      create: async ({ data }: { data: { soalId: string; kode: string; teks: string; benar: boolean } }) => {
        createdOptionCodes.push(data.kode);
        const created = { id: `opt-${data.kode.toLowerCase()}-new`, ...data };
        mockSoal.opsi.push(created);
        return created;
      },
      deleteMany: async ({ where }: { where: { id?: { in: string[] }; soalId?: string } }) => {
        if (where.id?.in) {
          deletedOptionIds.push(...where.id.in);
          mockSoal.opsi = mockSoal.opsi.filter((o) => !where.id!.in.includes(o.id));
        } else if (where.soalId) {
          mockSoal.opsi = [];
        }
        return { count: 1 };
      },
    },
    soalUjian: {
      update: async ({ data }: { data: Partial<MockSoal> }) => {
        mockSoal = {
          ...mockSoal,
          ...data,
          opsi: [...mockSoal.opsi].sort((a, b) => a.kode.localeCompare(b.kode)),
        };
        return { ...mockSoal, opsi: mockSoal.opsi.map((o) => ({ ...o })) };
      },
    },
  };

  Object.defineProperty(prisma, "$transaction", {
    configurable: true,
    value: async <T>(fn: (tx: typeof txClient) => Promise<T>) => fn(txClient),
  });

  const app = express().use(express.json());
  app.use(
    "/api/sekolah",
    tahap2CbtRoutes(async (req) => {
      const role = req.get("x-role");
      if (role === "ADMIN") return { sekolahId: "school-a", nama: "Admin", peran: "ADMIN" };
      if (role === "GURU_OWN") return { sekolahId: "school-a", nama: "Guru Pemilik", peran: "GURU", guruId: "teacher-a" };
      if (role === "GURU_OTHER") return { sekolahId: "school-a", nama: "Guru Lain", peran: "GURU", guruId: "teacher-b" };
      return null;
    }),
  );

  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const base = `http://127.0.0.1:${address.port}/api/sekolah`;
    const send = (path: string, method: string, role?: string, body?: unknown) =>
      fetch(base + path, {
        method,
        headers: { ...(role ? { "x-role": role } : {}), "content-type": "application/json" },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });

    // 1. Auth & authorization checks
    assert.equal((await send("/cbt/ujian/ujian-1/soal/soal-1", "PATCH", undefined, { teks: "X" })).status, 401);
    assert.equal((await send("/cbt/ujian/ujian-1/soal/soal-1", "PATCH", "GURU_OTHER", { teks: "X" })).status, 403);

    // 2. Validation checks
    const badBobot = await send("/cbt/ujian/ujian-1/soal/soal-1", "PATCH", "GURU_OWN", {
      tipe: "PG",
      teks: "Pertanyaan valid",
      bobot: 250,
      opsi: [
        { kode: "A", teks: "Satu", benar: true },
        { kode: "B", teks: "Dua", benar: false },
      ],
    });
    assert.equal(badBobot.status, 400);

    const multiKey = await send("/cbt/ujian/ujian-1/soal/soal-1", "PATCH", "GURU_OWN", {
      tipe: "PG",
      teks: "Pertanyaan valid",
      bobot: 20,
      opsi: [
        { kode: "A", teks: "Satu", benar: true },
        { kode: "B", teks: "Dua", benar: true },
      ],
    });
    assert.equal(multiKey.status, 400);

    // 3. Successful in-place update preserving OpsiSoal IDs, adding D, removing C
    const okRes = await send("/cbt/ujian/ujian-1/soal/soal-1", "PATCH", "GURU_OWN", {
      tipe: "PG",
      teks: "Ibu kota Provinsi Jawa Barat adalah?",
      bobot: 25,
      pembahasan: "Bandung adalah ibu kota Jawa Barat.",
      opsi: [
        { kode: "A", teks: "Bandung", benar: true },
        { kode: "B", teks: "Jakarta", benar: false },
        { kode: "D", teks: "Semarang", benar: false },
      ],
    });
    assert.equal(okRes.status, 200);
    const okJson = (await okRes.json()) as { soal: MockSoal; hasAttempts: boolean };
    assert.equal(okJson.hasAttempts, false);
    assert.equal(okJson.soal.bobot, 25);
    assert.equal(okJson.soal.teks, "Ibu kota Provinsi Jawa Barat adalah?");
    assert.deepEqual(updatedOptionIds, ["opt-a", "opt-b"]);
    assert.deepEqual(createdOptionCodes, ["D"]);
    assert.deepEqual(deletedOptionIds, ["opt-c"]);
    assert.equal(okJson.soal.opsi.find((o) => o.kode === "A")?.id, "opt-a");
    assert.equal(okJson.soal.opsi.find((o) => o.kode === "A")?.benar, true);

    // 4. Active exam session protections (409 on destructive changes, 200 with notice on safe edits)
    jawabanForSoal = 3;
    attemptsForUjian = 3;
    referencedOptionIds = new Set(["opt-b"]);

    const changeTypeRes = await send("/cbt/ujian/ujian-1/soal/soal-1", "PATCH", "ADMIN", {
      tipe: "ESAI",
      teks: "Jelaskan ibu kota Jawa Barat",
      bobot: 25,
      kunciEsai: "Bandung",
    });
    assert.equal(changeTypeRes.status, 409);

    const dropReferencedOptRes = await send("/cbt/ujian/ujian-1/soal/soal-1", "PATCH", "ADMIN", {
      tipe: "PG",
      teks: "Ibu kota Provinsi Jawa Barat adalah?",
      bobot: 25,
      opsi: [
        { kode: "A", teks: "Bandung", benar: true },
        { kode: "D", teks: "Semarang", benar: false },
      ],
    });
    assert.equal(dropReferencedOptRes.status, 409);

    const safeSessionEditRes = await send("/cbt/ujian/ujian-1/soal/soal-1", "PATCH", "ADMIN", {
      tipe: "PG",
      teks: "Ibu kota Provinsi Jawa Barat (revisi) adalah?",
      bobot: 15,
      opsi: [
        { kode: "A", teks: "Kota Bandung", benar: true },
        { kode: "B", teks: "DKI Jakarta", benar: false },
        { kode: "D", teks: "Kota Semarang", benar: false },
      ],
    });
    assert.equal(safeSessionEditRes.status, 200);
    const safeSessionJson = (await safeSessionEditRes.json()) as { soal: MockSoal; hasAttempts: boolean; message: string };
    assert.equal(safeSessionJson.hasAttempts, true);
    assert.equal(safeSessionJson.soal.bobot, 15);
    assert.match(safeSessionJson.message, /sesi ujian siswa/i);

    // 5. DELETE guard when question already has student answers
    const deleteBlocked = await send("/cbt/ujian/ujian-1/soal/soal-1", "DELETE", "ADMIN");
    assert.equal(deleteBlocked.status, 409);
  } finally {
    server.close();
    await once(server, "close");
    await prisma.$disconnect();
    await pool.end();
    await loginPool.end();
  }
});
