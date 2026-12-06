import { strict as assert } from "node:assert";
import { once } from "node:events";
import { test } from "node:test";
import express from "express";

test("teacher CBT overview reaches its own session gate without opening admin management routes", async () => {
  process.env.DATABASE_URL = "postgresql://test:test@127.0.0.1:5432/test";
  const { prisma, pool, loginPool } = await import("./db.js");
  const { schoolManagementRoutes } = await import("./school-management-routes.js");
  const { tahap2CbtRoutes } = await import("./cbt-routes.js");

  Object.defineProperty(prisma.sekolah, "findUnique", { configurable: true, value: async () => ({ plan: "pro" }) });
  Object.defineProperty(prisma.kelas, "findMany", { configurable: true, value: async ({ where }: { where: { sekolahId: string } }) => {
    assert.equal(where.sekolahId, "school-a");
    return [{ id: "class-a", nama: "Kelas 9", waliGuruId: null }];
  } });
  Object.defineProperty(prisma.mapel, "findMany", { configurable: true, value: async ({ where }: { where: { sekolahId: string } }) => {
    assert.equal(where.sekolahId, "school-a");
    return [{ id: "english", nama: "Bahasa Inggris", kkm: 75 }];
  } });
  Object.defineProperty(prisma.jadwalPelajaran, "findMany", { configurable: true, value: async ({ where }: { where: { sekolahId: string; guruId: string } }) => {
    assert.deepEqual(where, { sekolahId: "school-a", guruId: "teacher-a" });
    return [{ kelasId: "class-a", mapelId: "english" }];
  } });
  Object.defineProperty(prisma.guru, "findMany", { configurable: true, value: async () => [{ id: "teacher-a", nama: "Guru Inggris" }] });
  Object.defineProperty(prisma.ujian, "findMany", { configurable: true, value: async () => [] });
  Object.defineProperty(prisma.tahunAjaran, "findMany", { configurable: true, value: async () => [] });
  Object.defineProperty(prisma.cbtPengaturan, "findUnique", { configurable: true, value: async () => null });

  const app = express().use(express.json());
  app.use("/api/sekolah", schoolManagementRoutes(async (req) => req.get("x-role") === "ADMIN" ? "school-a" : null));
  app.use("/api/sekolah", tahap2CbtRoutes(async (req) => {
    if (req.get("x-role") === "GURU") return { sekolahId: "school-a", nama: "Guru Inggris", peran: "GURU", guruId: "teacher-a" };
    if (req.get("x-role") === "ADMIN") return { sekolahId: "school-a", nama: "Admin", peran: "ADMIN" };
    return null;
  }));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const base = `http://127.0.0.1:${address.port}/api/sekolah`;
    const request = (path: string, role?: string, method = "GET") => fetch(base + path, {
      method,
      headers: { ...(role ? { "x-role": role } : {}), "content-type": "application/json" },
      ...(method === "POST" || method === "PATCH" ? { body: "{}" } : {}),
    });

    const teacherResponse = await request("/cbt/ujian", "GURU");
    assert.equal(teacherResponse.status, 200);
    const teacherData = await teacherResponse.json() as { mapel: Array<{ id: string; nama: string }> };
    assert.deepEqual(teacherData.mapel, [{ id: "english", nama: "Bahasa Inggris", kkm: 75 }]);
    assert.equal((await request("/cbt/ujian", "ADMIN")).status, 200);
    assert.equal((await request("/cbt/ujian")).status, 401);
    for (const [path, method] of [["/siswa", "POST"], ["/guru/one", "GET"], ["/guru/one", "PATCH"], ["/siswa/one/status", "PATCH"]]) {
      assert.equal((await request(path, "GURU", method)).status, 401);
    }
  } finally {
    server.close();
    await once(server, "close");
    await prisma.$disconnect();
    await pool.end();
    await loginPool.end();
  }
});
