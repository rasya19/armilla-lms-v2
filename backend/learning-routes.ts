import { Router } from "express";
import type { Request } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "./db.js";
import { parseGrade, parseLearningContent, parseLearningContentUpdate, parseSubmission } from "./learning-input.js";
import { offloadDataUrlToSupabaseStorage } from "./storage-upload.js";
import { filterActiveMapelsByCurriculum, isSubjectActiveInCurriculum, readSchoolCurriculumConfig } from "./curriculum-config.js";

type LearningSession = { sekolahId: string; peran: "ADMIN" | "SISWA" | "GURU"; siswaId: string | null; kelasId: string | null; guruId: string | null; wajibGantiPassword: boolean };
type GetSession = (req: Request) => Promise<LearningSession | null>;

export function learningRoutes(getSession: GetSession, today: () => Date) {
  const router = Router();
  router.use(async (req, res, next) => {
    try {
      const session = await getSession(req);
      if (!session) return res.status(401).json({ error: "Sesi tidak valid." });
      if (session.wajibGantiPassword) return res.status(403).json({ error: "Ganti password awal sebelum mengakses LMS." });
      res.locals.learning = session;
      next();
    } catch (error) {
      console.error("Gagal memeriksa sesi pembelajaran:", error);
      return res.status(503).json({ error: "Sesi pembelajaran tidak tersedia." });
    }
  });
  const scope = (s: LearningSession) => ({
    sekolahId: s.sekolahId,
    ...(s.peran === "GURU" ? { guruId: s.guruId ?? "" } : s.peran === "SISWA" ? { kelasId: s.kelasId ?? "" } : {}),
    kelas: { sekolahId: s.sekolahId }, guru: { sekolahId: s.sekolahId }, mapel: { sekolahId: s.sekolahId },
    tahunAjaran: { sekolahId: s.sekolahId, mulai: { lte: today() }, selesai: { gte: today() } },
  });
  const page = (value: unknown) => value === undefined ? 1 : typeof value === "string" && /^[1-9]\d{0,5}$/.test(value) ? Number(value) : null;
  const select = { id: true, judul: true, createdAt: true, kelas: { select: { nama: true } }, mapel: { select: { nama: true } }, guru: { select: { nama: true } }, tahunAjaran: { select: { nama: true, semester: true } } } as const;

  router.get("/penugasan", async (_req, res) => {
    const s: LearningSession = res.locals.learning;
    if (s.peran !== "GURU" || !s.guruId) return res.status(403).json({ error: "Hanya guru dapat membuat materi dan tugas." });
    try {
      const [rows, kelas, mapel] = await Promise.all([
        prisma.jadwalPelajaran.findMany({
          where: { ...scope(s), guruId: s.guruId },
          select: { id: true, hari: true, jamMulai: true, jamSelesai: true, kelas: { select: { id: true, nama: true } }, mapel: { select: { id: true, nama: true } }, tahunAjaran: { select: { nama: true, semester: true } } },
          orderBy: [{ hari: "asc" }, { jamMulai: "asc" }, { id: "asc" }], take: 2001,
        }),
        prisma.kelas.findMany({
          where: { sekolahId: s.sekolahId },
          select: { id: true, nama: true },
          orderBy: [{ nama: "asc" }, { id: "asc" }],
          take: 500,
        }),
        prisma.mapel.findMany({
          where: { sekolahId: s.sekolahId },
          select: { id: true, nama: true },
          orderBy: [{ nama: "asc" }, { id: "asc" }],
          take: 500,
        }),
      ]);
      if (rows.length > 2000) return res.status(409).json({ error: "Terlalu banyak jadwal; hubungi admin sekolah." });
      const curriculumConfig = await readSchoolCurriculumConfig(s.sekolahId);
      const activeMapel = curriculumConfig.configured
        ? filterActiveMapelsByCurriculum(curriculumConfig, mapel, null)
        : mapel;
      const filteredRows =
        curriculumConfig.configured && curriculumConfig.hideOutOfScopeData
          ? rows.filter((r) => isSubjectActiveInCurriculum(curriculumConfig, r.mapel, r.kelas))
          : rows;
      return res.json({ rows: filteredRows, kelas, mapel: activeMapel });
    } catch (error) {
      console.error("Gagal memuat penugasan guru:", error);
      return res.status(503).json({ error: "Penugasan guru belum dapat dimuat." });
    }
  });

  router.get("/:kind(materi|tugas)", async (req, res) => {
    const s: LearningSession = res.locals.learning;
    const p = page(req.query.page);
    if (!p) return res.status(400).json({ error: "Nomor halaman tidak valid." });
    const kelasId = req.query.kelasId;
    const mapelId = req.query.mapelId;
    if ((kelasId !== undefined && (typeof kelasId !== "string" || !kelasId || kelasId.length > 100)) || (mapelId !== undefined && (typeof mapelId !== "string" || !mapelId || mapelId.length > 100 || !kelasId))) return res.status(400).json({ error: "Filter kelas atau mata pelajaran tidak valid." });
    if (s.peran === "ADMIN" && !kelasId) return res.status(400).json({ error: "Pilih kelas terlebih dahulu." });
    if (s.peran === "SISWA" && kelasId && kelasId !== s.kelasId) return res.status(404).json({ error: "Kelas tidak ditemukan." });
    try {
      const base = scope(s);
      const effectiveKelasId = typeof kelasId === "string" ? kelasId : s.peran === "SISWA" ? s.kelasId : null;
      const [curriculumConfig, targetKelasObj, allSchoolMapel] = await Promise.all([
        readSchoolCurriculumConfig(s.sekolahId),
        effectiveKelasId
          ? prisma.kelas.findFirst({ where: { id: effectiveKelasId, sekolahId: s.sekolahId }, select: { id: true, nama: true } })
          : Promise.resolve(null),
        prisma.mapel.findMany({ where: { sekolahId: s.sekolahId }, select: { id: true, nama: true } }),
      ]);
      const allowedMapelIds =
        curriculumConfig.configured && curriculumConfig.hideOutOfScopeData
          ? filterActiveMapelsByCurriculum(curriculumConfig, allSchoolMapel, targetKelasObj).map((m) => m.id)
          : null;
      const where = typeof kelasId === "string"
        ? { sekolahId: base.sekolahId, kelasId, kelas: base.kelas, guru: base.guru, mapel: base.mapel, tahunAjaran: base.tahunAjaran, ...(typeof mapelId === "string" ? { mapelId: allowedMapelIds && !allowedMapelIds.includes(mapelId) ? "__EXCLUDED__" : mapelId } : allowedMapelIds ? { mapelId: { in: allowedMapelIds } } : {}) }
        : { ...base, ...(allowedMapelIds ? { mapelId: { in: allowedMapelIds } } : {}) };
      const common = { where, orderBy: [{ createdAt: "desc" as const }, { id: "desc" as const }], skip: (p - 1) * 25, take: 26 };
      const checkClass = typeof kelasId === "string"
        ? prisma.kelas.findFirst({ where: { id: kelasId, sekolahId: s.sekolahId }, select: { id: true } })
        : Promise.resolve({ id: "ok" });
      if (req.params.kind === "materi") {
        const [validClass, rows] = await Promise.all([
          checkClass,
          prisma.materiAjar.findMany({ ...common, select: { ...select, guruId: true, deskripsi: true, tautan: true } }),
        ]);
        if (!validClass) return res.status(404).json({ error: "Kelas tidak ditemukan." });
        return res.json({
          rows: rows.slice(0, 25).map(({ guruId, ...row }) => ({
            ...row,
            bisaKelola: s.peran === "ADMIN" || (s.peran === "GURU" && guruId === s.guruId),
          })),
          page: p,
          hasNext: rows.length > 25,
        });
      }
      const [validClass, rows] = await Promise.all([
        checkClass,
        prisma.tugas.findMany({ ...common, select: { ...select, guruId: true, instruksi: true, batasWaktu: true, pengumpulan: { where: { siswaId: s.peran === "SISWA" ? s.siswaId ?? "" : "" }, select: { id: true, jawaban: true, tautan: true, attachmentPhotoUrl: true, dikumpulkanPada: true, nilai: true, catatanGuru: true } } } }),
      ]);
      if (!validClass) return res.status(404).json({ error: "Kelas tidak ditemukan." });
      return res.json({
        rows: rows.slice(0, 25).map(({ guruId, ...row }) => ({
          ...row,
          bisaMenilai: s.peran === "ADMIN" || (s.peran === "GURU" && guruId === s.guruId),
          bisaKelola: s.peran === "ADMIN" || (s.peran === "GURU" && guruId === s.guruId),
        })),
        page: p,
        hasNext: rows.length > 25,
      });
    } catch (error) {
      console.error("Gagal memuat materi atau tugas:", error);
      return res.status(503).json({ error: "Materi atau tugas belum dapat dimuat." });
    }
  });

  router.post("/:kind(materi|tugas)", async (req, res) => {
    const s: LearningSession = res.locals.learning;
    if (s.peran !== "GURU" || !s.guruId) return res.status(403).json({ error: "Hanya guru dapat membuat materi dan tugas." });
    const kind = req.params.kind === "materi" ? "materi" : "tugas";
    const data = parseLearningContent(req.body, kind);
    if (!data) return res.status(400).json({ error: "Periksa kelas, mata pelajaran, judul, isi, tautan HTTPS, dan batas waktu." });
    try {
      const rawKelasIds: string[] = Array.isArray(req.body?.kelasIds)
        ? Array.from(
            new Set<string>(
              (req.body.kelasIds as unknown[])
                .filter((v: unknown): v is string => typeof v === "string" && v.trim().length > 0 && v.trim().length <= 100)
                .map((v: string) => v.trim()),
            ),
          ).slice(0, 50)
        : [];
      let targets: Array<{ tahunAjaranId: string; kelasId: string; mapelId: string }> = [];
      if (data.jadwalId && rawKelasIds.length <= 1) {
        const single = await prisma.jadwalPelajaran.findFirst({ where: { ...scope(s), id: data.jadwalId, guruId: s.guruId }, select: { tahunAjaranId: true, kelasId: true, mapelId: true } });
        if (!single) return res.status(404).json({ error: "Jadwal aktif tidak ditemukan." });
        targets = [single];
      } else {
        let resolvedMapelId = data.mapelId ?? "";
        let resolvedYearId = "";
        if (data.jadwalId) {
          const sched = await prisma.jadwalPelajaran.findFirst({
            where: { ...scope(s), id: data.jadwalId, guruId: s.guruId },
            select: { tahunAjaranId: true, kelasId: true, mapelId: true },
          });
          if (sched) {
            resolvedMapelId = resolvedMapelId || sched.mapelId;
            resolvedYearId = sched.tahunAjaranId;
          }
        }
        const requestedKelasIds = rawKelasIds.length > 0 ? rawKelasIds : (data.kelasId ? [data.kelasId] : []);
        if (!requestedKelasIds.length || !resolvedMapelId) {
          return res.status(400).json({ error: "Pilih minimal satu kelas dan mata pelajaran terlebih dahulu." });
        }
        const [validClasses, mapel, activeYear] = await Promise.all([
          prisma.kelas.findMany({ where: { id: { in: requestedKelasIds }, sekolahId: s.sekolahId }, select: { id: true } }),
          prisma.mapel.findFirst({ where: { id: resolvedMapelId, sekolahId: s.sekolahId }, select: { id: true } }),
          resolvedYearId
            ? Promise.resolve({ id: resolvedYearId })
            : prisma.tahunAjaran.findFirst({
                where: { sekolahId: s.sekolahId, mulai: { lte: today() }, selesai: { gte: today() } },
                select: { id: true },
              }),
        ]);
        if (!validClasses.length || !mapel) return res.status(404).json({ error: "Kelas atau mata pelajaran tidak ditemukan di sekolah ini." });
        let year = activeYear ?? await prisma.tahunAjaran.findFirst({
          where: { sekolahId: s.sekolahId },
          orderBy: { mulai: "desc" },
          select: { id: true },
        });
        if (!year) {
          const y = today().getUTCFullYear();
          year = await prisma.tahunAjaran.create({
            data: {
              sekolahId: s.sekolahId,
              nama: `${y}/${y + 1}`,
              semester: "Ganjil",
              mulai: new Date(`${y}-01-01T00:00:00.000Z`),
              selesai: new Date(`${y}-12-31T23:59:59.000Z`),
            },
            select: { id: true },
          });
        }
        targets = validClasses.map((k) => ({ tahunAjaranId: year!.id, kelasId: k.id, mapelId: mapel.id }));
      }
      if (!targets.length) return res.status(400).json({ error: "Pilih kelas dan mata pelajaran terlebih dahulu." });
      if (targets.length === 1) {
        const base = { ...targets[0], sekolahId: s.sekolahId, guruId: s.guruId, judul: data.judul };
        const result = kind === "materi"
          ? await prisma.materiAjar.create({ data: { ...base, deskripsi: data.isi, tautan: data.tautan, jenis: "TEKS_TAUTAN" }, select: { id: true } })
          : await prisma.tugas.create({ data: { ...base, instruksi: data.isi, batasWaktu: data.batasWaktu }, select: { id: true } });
        return res.status(201).json({ ...result, createdCount: 1 });
      }
      const created = await prisma.$transaction(
        targets.map((t) => {
          const base = { ...t, sekolahId: s.sekolahId, guruId: s.guruId, judul: data.judul };
          return kind === "materi"
            ? prisma.materiAjar.create({ data: { ...base, deskripsi: data.isi, tautan: data.tautan, jenis: "TEKS_TAUTAN" }, select: { id: true } })
            : prisma.tugas.create({ data: { ...base, instruksi: data.isi, batasWaktu: data.batasWaktu }, select: { id: true } });
        }),
      );
      return res.status(201).json({
        id: created[0]?.id,
        ids: created.map((c) => c.id),
        createdCount: created.length,
        message: `${kind === "materi" ? "Materi" : "Tugas"} berhasil dibagikan sekaligus ke ${created.length} kelas.`,
      });
    } catch (error) {
      console.error("Gagal membuat materi atau tugas:", error);
      return res.status(503).json({ error: "Materi atau tugas belum dapat disimpan." });
    }
  });

  router.patch("/:kind(materi|tugas)/:id", async (req, res) => {
    const s: LearningSession = res.locals.learning;
    if (s.peran === "SISWA" || (s.peran === "GURU" && !s.guruId)) {
      return res.status(403).json({ error: "Hanya admin atau guru pemilik yang dapat mengubah materi dan tugas." });
    }
    const kind = req.params.kind === "materi" ? "materi" : "tugas";
    const id = req.params.id;
    if (!id || id.length > 100) return res.status(400).json({ error: "ID materi atau tugas tidak valid." });
    const data = parseLearningContentUpdate(req.body, kind);
    if (!data) return res.status(400).json({ error: "Periksa judul, isi, tautan HTTPS, dan batas waktu." });
    const where = {
      id,
      sekolahId: s.sekolahId,
      ...(s.peran === "GURU" ? { guruId: s.guruId ?? "" } : {}),
    };
    try {
      const result = kind === "materi"
        ? await prisma.materiAjar.updateMany({
            where,
            data: { judul: data.judul, deskripsi: data.isi, tautan: data.tautan },
          })
        : await prisma.tugas.updateMany({
            where,
            data: { judul: data.judul, instruksi: data.isi, batasWaktu: data.batasWaktu },
          });
      if (!result.count) {
        return res.status(404).json({ error: `${kind === "materi" ? "Materi" : "Tugas"} tidak ditemukan atau bukan milik Anda.` });
      }
      return res.json({ message: `${kind === "materi" ? "Materi" : "Tugas"} diperbarui.` });
    } catch (error) {
      console.error("Gagal memperbarui materi atau tugas:", error);
      return res.status(503).json({ error: "Materi atau tugas belum dapat diperbarui." });
    }
  });

  router.delete("/:kind(materi|tugas)/:id", async (req, res) => {
    const s: LearningSession = res.locals.learning;
    if (s.peran === "SISWA" || (s.peran === "GURU" && !s.guruId)) {
      return res.status(403).json({ error: "Hanya admin atau guru pemilik yang dapat menghapus materi dan tugas." });
    }
    const kind = req.params.kind === "materi" ? "materi" : "tugas";
    const id = req.params.id;
    if (!id || id.length > 100) return res.status(400).json({ error: "ID materi atau tugas tidak valid." });
    const where = {
      id,
      sekolahId: s.sekolahId,
      ...(s.peran === "GURU" ? { guruId: s.guruId ?? "" } : {}),
    };
    try {
      if (kind === "materi") {
        const result = await prisma.materiAjar.deleteMany({ where });
        if (!result.count) {
          return res.status(404).json({ error: "Materi tidak ditemukan atau bukan milik Anda." });
        }
        return res.json({ message: "Materi dihapus." });
      }
      const deleted = await prisma.$transaction(async (tx) => {
        const existing = await tx.tugas.findFirst({ where, select: { id: true } });
        if (!existing) return false;
        await tx.pengumpulanTugas.deleteMany({ where: { tugasId: existing.id } });
        await tx.tugas.delete({ where: { id: existing.id } });
        return true;
      });
      if (!deleted) {
        return res.status(404).json({ error: "Tugas tidak ditemukan atau bukan milik Anda." });
      }
      return res.json({ message: "Tugas dihapus." });
    } catch (error) {
      console.error("Gagal menghapus materi atau tugas:", error);
      return res.status(503).json({ error: "Materi atau tugas belum dapat dihapus." });
    }
  });

  router.post("/tugas/:id/pengumpulan", async (req, res) => {
    const s: LearningSession = res.locals.learning;
    if (s.peran !== "SISWA" || !s.siswaId || !s.kelasId) return res.status(403).json({ error: "Hanya siswa yang ditempatkan di kelas dapat mengumpulkan tugas." });
    const data = parseSubmission(req.body);
    if (!data) return res.status(400).json({ error: "Isi minimal jawaban teks, tautan, atau unggah foto tugas" });
    try {
      const storedPhotoUrl = data.attachmentPhotoUrl
        ? await offloadDataUrlToSupabaseStorage({
            value: data.attachmentPhotoUrl,
            sekolahId: s.sekolahId,
            category: "tugas",
          })
        : null;
      const saved = await prisma.$transaction(async (tx) => {
        const siswa = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Siswa" WHERE "id" = ${s.siswaId} AND "sekolahId" = ${s.sekolahId} AND "kelasId" = ${s.kelasId} AND "status" = 'Aktif' FOR UPDATE`;
        if (!siswa.length) return false;
        const task = await tx.tugas.findFirst({ where: { ...scope(s), id: req.params.id }, select: { id: true } });
        if (!task) return false;
        await tx.pengumpulanTugas.create({
          data: { ...data, attachmentPhotoUrl: storedPhotoUrl, tugasId: task.id, siswaId: s.siswaId ?? "" },
        });
        return true;
      });
      if (!saved) return res.status(404).json({ error: "Tugas atau penempatan kelas tidak ditemukan." });
      return res.status(201).json({ message: "Tugas dikumpulkan." });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return res.status(409).json({ error: "Tugas sudah dikumpulkan dan belum dapat diubah." });
      console.error("Gagal mengumpulkan tugas:", error);
      return res.status(503).json({ error: "Tugas belum dapat dikumpulkan." });
    }
  });

  router.get("/tugas/:id/pengumpulan", async (req, res) => {
    const s: LearningSession = res.locals.learning;
    if (s.peran === "SISWA" || (s.peran === "GURU" && !s.guruId)) return res.status(403).json({ error: "Hanya admin atau guru pemilik tugas dapat melihat jawaban." });
    const p = page(req.query.page);
    if (!p) return res.status(400).json({ error: "Nomor halaman tidak valid." });
    try {
      const task = await prisma.tugas.findFirst({ where: { ...scope(s), id: req.params.id }, select: { id: true, kelasId: true, batasWaktu: true } });
      if (!task) return res.status(404).json({ error: "Tugas tidak ditemukan." });
      const rows = await prisma.pengumpulanTugas.findMany({
        where: { tugasId: task.id, siswa: { sekolahId: s.sekolahId } },
        select: { id: true, jawaban: true, tautan: true, attachmentPhotoUrl: true, dikumpulkanPada: true, nilai: true, catatanGuru: true, siswa: { select: { nama: true, nisn: true } } },
        orderBy: [{ dikumpulkanPada: "asc" }, { id: "asc" }], skip: (p - 1) * 25, take: 26,
      });
      return res.json({ rows: rows.slice(0, 25), page: p, hasNext: rows.length > 25, batasWaktu: task.batasWaktu });
    } catch (error) {
      console.error("Gagal memuat pengumpulan:", error);
      return res.status(503).json({ error: "Pengumpulan belum dapat dimuat." });
    }
  });

  router.patch("/tugas/:id/pengumpulan/:submissionId", async (req, res) => {
    const s: LearningSession = res.locals.learning;
    if (s.peran === "SISWA" || (s.peran === "GURU" && !s.guruId)) return res.status(403).json({ error: "Hanya admin atau guru pemilik tugas dapat memberi nilai." });
    const data = parseGrade(req.body);
    if (!data) return res.status(400).json({ error: "Nilai harus antara 0 dan 100; komentar maksimal 2000 karakter." });
    try {
      const result = await prisma.pengumpulanTugas.updateMany({
        where: { id: req.params.submissionId, tugasId: req.params.id, siswa: { sekolahId: s.sekolahId }, tugas: scope(s) },
        data,
      });
      if (!result.count) return res.status(404).json({ error: "Tugas atau pengumpulan tidak ditemukan." });
      return res.json({ message: "Nilai disimpan." });
    } catch (error) {
      console.error("Gagal menyimpan nilai tugas:", error);
      return res.status(503).json({ error: "Nilai belum dapat disimpan." });
    }
  });
  return router;
}
