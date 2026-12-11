import { Router } from "express";
import type { Request } from "express";
import { randomBytes } from "crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "./db.js";
import { parseAcademicYear, parseSchedule, parseSubject } from "./academic-input.js";
import {
  findMissingDefaultSubjects,
  getCanonicalSubjectName,
  normalizeSubjectKey,
  parseSubjectJenjangFilter,
  planSubjectDeduplication,
  type SubjectJenjangFilter,
} from "./default-subjects.js";

async function migrateMapelReferences(
  tx: Prisma.TransactionClient,
  sekolahId: string,
  sourceMapelId: string,
  targetMapelId: string,
): Promise<void> {
  if (sourceMapelId === targetMapelId) return;
  await tx.nilai.updateMany({
    where: { sekolahId, mapelId: sourceMapelId },
    data: { mapelId: targetMapelId },
  });
  await tx.jadwalPelajaran.updateMany({
    where: { sekolahId, mapelId: sourceMapelId },
    data: { mapelId: targetMapelId },
  });
  await tx.agendaMengajar.updateMany({
    where: { sekolahId, mapelId: sourceMapelId },
    data: { mapelId: targetMapelId },
  });
  await tx.materiAjar.updateMany({
    where: { sekolahId, mapelId: sourceMapelId },
    data: { mapelId: targetMapelId },
  });
  await tx.tugas.updateMany({
    where: { sekolahId, mapelId: sourceMapelId },
    data: { mapelId: targetMapelId },
  });
  await tx.ujian.updateMany({
    where: { sekolahId, mapelId: sourceMapelId },
    data: { mapelId: targetMapelId },
  });
  await tx.modulKesetaraan.updateMany({
    where: { sekolahId, mapelId: sourceMapelId },
    data: { mapelId: targetMapelId },
  });
}

export function academicRoutes(schoolForRequest: (req: Request) => Promise<string | null>, _today?: () => Date) {
  const router = Router();

  router.use(async (req, res, next) => {
    try {
      const sekolahId = await schoolForRequest(req);
      if (!sekolahId) return res.status(401).json({ error: "Sesi tidak valid." });
      res.locals.sekolahId = sekolahId;
      next();
    } catch (error) {
      console.error("Gagal memeriksa sesi akademik:", error);
      return res.status(503).json({ error: "Sesi sekolah belum tersedia." });
    }
  });

  async function seedDefaultSubjectsForSchool(
    sekolahId: string,
    jenjang: SubjectJenjangFilter,
    onlyWhenEmpty: boolean,
  ): Promise<{ createdCount: number; totalCount: number }> {
    return prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Sekolah" WHERE "id" = ${sekolahId} FOR UPDATE`;
      const existing = await tx.mapel.findMany({
        where: { sekolahId },
        select: { nama: true },
      });
      if (onlyWhenEmpty && existing.length > 0) {
        return { createdCount: 0, totalCount: existing.length };
      }
      const missing = findMissingDefaultSubjects(
        existing.map((item) => item.nama),
        jenjang,
      );
      const remainingCapacity = Math.max(0, 500 - existing.length);
      const toCreate = missing.slice(0, remainingCapacity);
      if (toCreate.length > 0) {
        await tx.mapel.createMany({
          data: toCreate.map((item) => ({
            sekolahId,
            kode: randomBytes(16).toString("hex"),
            nama: item.nama,
            kkm: item.kkm,
          })),
        });
      }
      return { createdCount: toCreate.length, totalCount: existing.length + toCreate.length };
    });
  }

  router.get("/", async (_req, res) => {
    try {
      const sekolahId: string = res.locals.sekolahId;
      const [tahun, initialMapel, kelas, guru, jadwal] = await Promise.all([
        prisma.tahunAjaran.findMany({ where: { sekolahId }, select: { id: true, nama: true, semester: true, mulai: true, selesai: true }, orderBy: [{ mulai: "desc" }, { id: "asc" }], take: 501 }),
        prisma.mapel.findMany({ where: { sekolahId }, select: { id: true, nama: true, kkm: true }, orderBy: [{ nama: "asc" }, { id: "asc" }], take: 501 }),
        prisma.kelas.findMany({ where: { sekolahId }, select: { id: true, nama: true }, orderBy: [{ nama: "asc" }, { id: "asc" }], take: 501 }),
        prisma.guru.findMany({ where: { sekolahId, status: "Aktif" }, select: { id: true, nama: true }, orderBy: [{ nama: "asc" }, { id: "asc" }], take: 501 }),
        prisma.jadwalPelajaran.findMany({ where: { sekolahId }, select: { id: true, tahunAjaranId: true, kelasId: true, mapelId: true, guruId: true, hari: true, jamMulai: true, jamSelesai: true }, orderBy: [{ hari: "asc" }, { jamMulai: "asc" }, { id: "asc" }], take: 2001 }),
      ]);
      let mapel = initialMapel;
      if (mapel.length === 0) {
        try {
          const seeded = await seedDefaultSubjectsForSchool(sekolahId, "ALL", true);
          if (seeded.createdCount > 0) {
            mapel = await prisma.mapel.findMany({
              where: { sekolahId },
              select: { id: true, nama: true, kkm: true },
              orderBy: [{ nama: "asc" }, { id: "asc" }],
              take: 501,
            });
          }
        } catch (seedError) {
          console.error("Gagal auto-seed mata pelajaran standar kesetaraan:", seedError);
        }
      }
      if (tahun.length > 500 || mapel.length > 500 || kelas.length > 500 || guru.length > 500 || jadwal.length > 2000) return res.status(409).json({ error: "Batas data akademik terlampaui." });
      return res.json({ tahun, mapel, kelas, guru, jadwal });
    } catch (error) {
      console.error("Gagal memuat data akademik:", error);
      return res.status(503).json({ error: "Data akademik belum dapat dimuat." });
    }
  });

  router.post("/tahun", async (req, res) => {
    const data = parseAcademicYear(req.body);
    if (!data) return res.status(400).json({ error: "Periksa nama, semester, dan tanggal tahun ajaran." });
    try {
      const sekolahId: string = res.locals.sekolahId;
      const result = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "Sekolah" WHERE "id" = ${sekolahId} FOR UPDATE`;
        if (await tx.tahunAjaran.count({ where: { sekolahId } }) >= 500) throw new Error("LIMIT");
        return tx.tahunAjaran.create({ data: { ...data, sekolahId } });
      });
      return res.status(201).json({ id: result.id });
    } catch (error) {
      if (error instanceof Error && error.message === "LIMIT") return res.status(409).json({ error: "Batas 500 tahun ajaran tercapai." });
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return res.status(409).json({ error: "Nama tahun ajaran dan semester sudah ada." });
      console.error("Gagal menyimpan tahun ajaran:", error);
      return res.status(503).json({ error: "Tahun ajaran belum dapat disimpan." });
    }
  });

  router.patch("/tahun/:id", async (req, res) => {
    const data = parseAcademicYear(req.body);
    if (!data) return res.status(400).json({ error: "Periksa nama, semester, dan tanggal tahun ajaran." });
    try {
      const result = await prisma.tahunAjaran.updateMany({ where: { id: req.params.id, sekolahId: res.locals.sekolahId }, data });
      if (!result.count) return res.status(404).json({ error: "Tahun ajaran tidak ditemukan." });
      return res.json({ message: "Tahun ajaran diperbarui." });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return res.status(409).json({ error: "Nama tahun ajaran dan semester sudah ada." });
      console.error("Gagal memperbarui tahun ajaran:", error);
      return res.status(503).json({ error: "Tahun ajaran belum dapat diperbarui." });
    }
  });

  router.delete("/tahun/:id", async (req, res) => {
    try {
      const result = await prisma.tahunAjaran.deleteMany({ where: { id: req.params.id, sekolahId: res.locals.sekolahId } });
      if (!result.count) return res.status(404).json({ error: "Tahun ajaran tidak ditemukan." });
      return res.json({ message: "Tahun ajaran dihapus." });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && (error.code === "P2003" || error.code === "P2014")) return res.status(409).json({ error: "Tahun ajaran masih digunakan data akademik dan tidak dapat dihapus." });
      console.error("Gagal menghapus tahun ajaran:", error);
      return res.status(503).json({ error: "Tahun ajaran belum dapat dihapus." });
    }
  });

  router.post("/mapel/seed-defaults", async (req, res) => {
    try {
      const sekolahId: string = res.locals.sekolahId;
      const jenjang = parseSubjectJenjangFilter(req.body?.jenjang);
      const seeded = await seedDefaultSubjectsForSchool(sekolahId, jenjang, false);
      const label =
        jenjang === "PAKET_A"
          ? "Paket A"
          : jenjang === "PAKET_B"
            ? "Paket B"
            : jenjang === "PAKET_C_IPA"
              ? "Paket C (IPA)"
              : jenjang === "PAKET_C_IPS"
                ? "Paket C (IPS)"
                : jenjang === "PAKET_C"
                  ? "Paket C (IPA & IPS)"
                  : "Paket A, B, dan C";
      const message =
        seeded.createdCount > 0
          ? `${seeded.createdCount} mata pelajaran standar kesetaraan (${label}) berhasil ditambahkan tanpa mengubah data lama.`
          : `Semua mata pelajaran standar kesetaraan (${label}) sudah tersedia di sekolah ini.`;
      return res.json({ ...seeded, jenjang, message });
    } catch (error) {
      console.error("Gagal memuat mata pelajaran standar kesetaraan:", error);
      return res.status(503).json({ error: "Mata pelajaran standar belum dapat dimuat." });
    }
  });

  router.post("/mapel", async (req, res) => {
    const data = parseSubject(req.body);
    if (!data) return res.status(400).json({ error: "Periksa nama mata pelajaran dan KKM (0–100)." });
    try {
      const sekolahId: string = res.locals.sekolahId;
      const result = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "Sekolah" WHERE "id" = ${sekolahId} FOR UPDATE`;
        if (await tx.mapel.count({ where: { sekolahId } }) >= 500) throw new Error("LIMIT");
        return tx.mapel.create({ data: { ...data, sekolahId, kode: randomBytes(16).toString("hex") } });
      });
      return res.status(201).json({ id: result.id });
    } catch (error) {
      if (error instanceof Error && error.message === "LIMIT") return res.status(409).json({ error: "Batas 500 mata pelajaran tercapai." });
      console.error("Gagal menyimpan mata pelajaran:", error);
      return res.status(503).json({ error: "Mata pelajaran belum dapat disimpan." });
    }
  });

  router.patch("/mapel/:id", async (req, res) => {
    const data = parseSubject(req.body);
    if (!data) return res.status(400).json({ error: "Periksa nama mata pelajaran dan KKM (0–100)." });
    try {
      const result = await prisma.mapel.updateMany({ where: { id: req.params.id, sekolahId: res.locals.sekolahId }, data });
      if (!result.count) return res.status(404).json({ error: "Mata pelajaran tidak ditemukan." });
      return res.json({ message: "Mata pelajaran diperbarui." });
    } catch (error) {
      console.error("Gagal memperbarui mata pelajaran:", error);
      return res.status(503).json({ error: "Mata pelajaran belum dapat diperbarui." });
    }
  });

  router.post("/mapel/deduplicate", async (_req, res) => {
    try {
      const sekolahId: string = res.locals.sekolahId;
      const summary = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "Sekolah" WHERE "id" = ${sekolahId} FOR UPDATE`;
        const allSubjects = await tx.mapel.findMany({
          where: { sekolahId },
          select: { id: true, nama: true },
          orderBy: { nama: "asc" },
        });
        const plans = planSubjectDeduplication(allSubjects);
        const mergedDetails: Array<{ removed: string; kept: string }> = [];
        for (const plan of plans) {
          for (const dup of plan.duplicates) {
            await migrateMapelReferences(tx, sekolahId, dup.id, plan.keeper.id);
            await tx.mapel.deleteMany({ where: { id: dup.id, sekolahId } });
            mergedDetails.push({ removed: dup.nama, kept: plan.keeper.nama });
          }
        }
        return {
          removedCount: mergedDetails.length,
          mergedDetails,
        };
      });

      const message =
        summary.removedCount > 0
          ? `${summary.removedCount} mata pelajaran ganda berhasil digabung dan dihapus (${summary.mergedDetails
              .slice(0, 3)
              .map((item) => `${item.removed} → ${item.kept}`)
              .join(", ")}${summary.mergedDetails.length > 3 ? ", ..." : ""}).`
          : "Tidak ditemukan mata pelajaran ganda di sekolah ini.";
      return res.json({ ...summary, message });
    } catch (error) {
      console.error("Gagal merapikan mata pelajaran ganda:", error);
      return res.status(503).json({ error: "Mata pelajaran ganda belum dapat dirapikan." });
    }
  });

  router.post("/mapel/bulk-delete", async (req, res) => {
    const rawIds = req.body?.ids;
    if (!Array.isArray(rawIds)) {
      return res.status(400).json({ error: "Pilih minimal satu mata pelajaran untuk dihapus." });
    }
    const ids = Array.from(
      new Set(
        rawIds
          .filter((id): id is string => typeof id === "string")
          .map((id) => id.trim())
          .filter((id) => id.length > 0 && id.length <= 128),
      ),
    );
    if (ids.length === 0 || ids.length > 100) {
      return res.status(400).json({ error: "Jumlah mata pelajaran yang dipilih harus antara 1 sampai 100." });
    }
    try {
      const sekolahId: string = res.locals.sekolahId;
      const allSubjects = await prisma.mapel.findMany({
        where: { sekolahId },
        select: { id: true, nama: true },
      });
      const idSet = new Set(ids);
      const targets = allSubjects.filter((item) => idSet.has(item.id));
      if (targets.length === 0) {
        return res.status(404).json({ error: "Mata pelajaran terpilih tidak ditemukan di sekolah ini." });
      }
      const remainingByCanonical = new Map<string, { id: string; nama: string }>();
      for (const item of allSubjects) {
        if (idSet.has(item.id)) continue;
        const canonicalKey = normalizeSubjectKey(getCanonicalSubjectName(item.nama));
        if (!remainingByCanonical.has(canonicalKey)) {
          remainingByCanonical.set(canonicalKey, item);
        }
      }
      let deletedCount = 0;
      const skippedUsed: string[] = [];
      for (const target of targets) {
        try {
          const outcome = await prisma.$transaction(async (tx) => {
            const locked = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Mapel" WHERE "id" = ${target.id} AND "sekolahId" = ${sekolahId} FOR UPDATE`;
            if (!locked.length) return "missing" as const;
            const canonicalKey = normalizeSubjectKey(getCanonicalSubjectName(target.nama));
            const sibling = remainingByCanonical.get(canonicalKey);
            if (sibling) {
              await migrateMapelReferences(tx, sekolahId, target.id, sibling.id);
            } else if (await tx.nilai.count({ where: { mapelId: target.id } })) {
              return "used" as const;
            }
            await tx.mapel.deleteMany({ where: { id: target.id, sekolahId } });
            return "deleted" as const;
          });
          if (outcome === "deleted") deletedCount += 1;
          else if (outcome === "used") skippedUsed.push(target.nama);
        } catch (err) {
          if (err instanceof Prisma.PrismaClientKnownRequestError && (err.code === "P2003" || err.code === "P2014")) {
            skippedUsed.push(target.nama);
          } else {
            throw err;
          }
        }
      }
      if (deletedCount === 0 && skippedUsed.length > 0) {
        return res.status(409).json({
          deletedCount: 0,
          skippedUsed,
          error: `${skippedUsed.length} mata pelajaran terpilih masih digunakan data nilai/akademik dan tidak dapat dihapus (${skippedUsed.slice(0, 3).join(", ")}${skippedUsed.length > 3 ? ", ..." : ""}).`,
        });
      }
      const message =
        skippedUsed.length > 0
          ? `${deletedCount} mata pelajaran dihapus. ${skippedUsed.length} dilewati karena masih digunakan (${skippedUsed.slice(0, 3).join(", ")}${skippedUsed.length > 3 ? ", ..." : ""}).`
          : `${deletedCount} mata pelajaran berhasil dihapus.`;
      return res.json({ deletedCount, skippedUsed, message });
    } catch (error) {
      console.error("Gagal menghapus mata pelajaran secara massal:", error);
      return res.status(503).json({ error: "Mata pelajaran terpilih belum dapat dihapus." });
    }
  });

  router.delete("/mapel/:id", async (req, res) => {
    try {
      const sekolahId: string = res.locals.sekolahId;
      const result = await prisma.$transaction(async (tx) => {
        const locked = await tx.$queryRaw<{ id: string; nama: string }[]>`SELECT "id", "nama" FROM "Mapel" WHERE "id" = ${req.params.id} AND "sekolahId" = ${sekolahId} FOR UPDATE`;
        if (!locked.length) return "missing";
        const targetNama = locked[0].nama;
        const canonicalKey = normalizeSubjectKey(getCanonicalSubjectName(targetNama));
        const others = await tx.mapel.findMany({
          where: { sekolahId, id: { not: req.params.id } },
          select: { id: true, nama: true },
        });
        const sibling = others.find(
          (item) => normalizeSubjectKey(getCanonicalSubjectName(item.nama)) === canonicalKey,
        );
        if (sibling) {
          await migrateMapelReferences(tx, sekolahId, req.params.id, sibling.id);
        } else if (await tx.nilai.count({ where: { mapelId: req.params.id } })) {
          return "used";
        }
        await tx.mapel.deleteMany({ where: { id: req.params.id, sekolahId } });
        return "deleted";
      });
      if (result === "missing") return res.status(404).json({ error: "Mata pelajaran tidak ditemukan." });
      if (result === "used") return res.status(409).json({ error: "Mata pelajaran masih digunakan data nilai dan tidak dapat dihapus." });
      return res.json({ message: "Mata pelajaran dihapus." });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && (error.code === "P2003" || error.code === "P2014")) return res.status(409).json({ error: "Mata pelajaran masih digunakan data akademik dan tidak dapat dihapus." });
      console.error("Gagal menghapus mata pelajaran:", error);
      return res.status(503).json({ error: "Mata pelajaran belum dapat dihapus." });
    }
  });

  router.post("/jadwal", async (req, res) => {
    const data = parseSchedule(req.body);
    if (!data) return res.status(400).json({ error: "Periksa tahun ajaran, kelas, guru, mata pelajaran, hari, dan jam." });
    try {
      const sekolahId: string = res.locals.sekolahId;
      const result = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "Sekolah" WHERE "id" = ${sekolahId} FOR UPDATE`;
        const [year, klass, subject, teacher, scheduleCount, duplicate] = await Promise.all([
          tx.tahunAjaran.findFirst({ where: { id: data.tahunAjaranId, sekolahId }, select: { id: true } }),
          tx.kelas.findFirst({ where: { id: data.kelasId, sekolahId }, select: { id: true } }),
          tx.mapel.findFirst({ where: { id: data.mapelId, sekolahId }, select: { id: true } }),
          tx.guru.findFirst({ where: { id: data.guruId, sekolahId, status: "Aktif" }, select: { id: true } }),
          tx.jadwalPelajaran.count({ where: { sekolahId } }),
          tx.jadwalPelajaran.findFirst({ where: { ...data, sekolahId }, select: { id: true } }),
        ]);
        if (!year || !klass || !subject || !teacher) throw new Error("INVALID_REFERENCE");
        if (scheduleCount >= 2000) throw new Error("LIMIT");
        if (duplicate) throw new Error("DUPLICATE");
        return tx.jadwalPelajaran.create({ data: { ...data, sekolahId }, select: { id: true } });
      });
      return res.status(201).json(result);
    } catch (error) {
      if (error instanceof Error && error.message === "INVALID_REFERENCE") return res.status(400).json({ error: "Data akademik atau guru aktif tidak ditemukan di sekolah ini." });
      if (error instanceof Error && error.message === "LIMIT") return res.status(409).json({ error: "Batas 2000 jadwal tercapai." });
      if (error instanceof Error && error.message === "DUPLICATE") return res.status(409).json({ error: "Jadwal yang sama sudah ada." });
      console.error("Gagal menyimpan jadwal:", error);
      return res.status(503).json({ error: "Jadwal belum dapat disimpan." });
    }
  });

  router.patch("/jadwal/:id", async (req, res) => {
    const data = parseSchedule(req.body);
    if (!data) return res.status(400).json({ error: "Periksa tahun ajaran, kelas, guru, mata pelajaran, hari, dan jam." });
    try {
      const sekolahId: string = res.locals.sekolahId;
      const result = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "Sekolah" WHERE "id" = ${sekolahId} FOR UPDATE`;
        const [year, klass, subject, teacher, duplicate] = await Promise.all([
          tx.tahunAjaran.findFirst({ where: { id: data.tahunAjaranId, sekolahId }, select: { id: true } }),
          tx.kelas.findFirst({ where: { id: data.kelasId, sekolahId }, select: { id: true } }),
          tx.mapel.findFirst({ where: { id: data.mapelId, sekolahId }, select: { id: true } }),
          tx.guru.findFirst({ where: { id: data.guruId, sekolahId, status: "Aktif" }, select: { id: true } }),
          tx.jadwalPelajaran.findFirst({ where: { ...data, sekolahId, id: { not: req.params.id } }, select: { id: true } }),
        ]);
        if (!year || !klass || !subject || !teacher) throw new Error("INVALID_REFERENCE");
        if (duplicate) throw new Error("DUPLICATE");
        return tx.jadwalPelajaran.updateMany({ where: { id: req.params.id, sekolahId }, data });
      });
      if (!result.count) return res.status(404).json({ error: "Jadwal tidak ditemukan." });
      return res.json({ message: "Jadwal diperbarui." });
    } catch (error) {
      if (error instanceof Error && error.message === "INVALID_REFERENCE") return res.status(400).json({ error: "Data akademik atau guru aktif tidak ditemukan di sekolah ini." });
      if (error instanceof Error && error.message === "DUPLICATE") return res.status(409).json({ error: "Jadwal yang sama sudah ada." });
      console.error("Gagal memperbarui jadwal:", error);
      return res.status(503).json({ error: "Jadwal belum dapat diperbarui." });
    }
  });

  router.delete("/jadwal/:id", async (req, res) => {
    try {
      const result = await prisma.jadwalPelajaran.deleteMany({ where: { id: req.params.id, sekolahId: res.locals.sekolahId } });
      if (!result.count) return res.status(404).json({ error: "Jadwal tidak ditemukan." });
      return res.json({ message: "Jadwal dihapus." });
    } catch (error) {
      console.error("Gagal menghapus jadwal:", error);
      return res.status(503).json({ error: "Jadwal belum dapat dihapus." });
    }
  });

  return router;
}
