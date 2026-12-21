import crypto from "node:crypto";
import { Router } from "express";
import type { Request } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "./db.js";
import { hashPassword, isValidPasswordLength } from "./password.js";
import { tenantAccessible } from "./tenant-access.js";
import { fetchRegionsFromSiput } from "./wilayah-proxy.js";
import {
  computeVervalCompleteness,
  detectPaketCategory,
  formatIsoDate,
  normalizeVervalStatus,
  VALID_STATUS_VERVAL_DINAS,
  type VervalDinasStatus,
} from "./verval-routes.js";

export type ManualVervalChecklist = {
  kk: boolean;
  aktaKtp: boolean;
  ijazah: boolean;
  suratPindah: boolean;
};

export type ManualDinasStudentRecord = {
  id: string;
  sumberVerval: "MANUAL_DINAS";
  wilayah: string;
  pkbmNama: string;
  pkbmNpsn: string | null;
  nisn: string;
  nama: string;
  nik: string | null;
  noKk: string | null;
  namaIbuKandung: string | null;
  paketKategori: "Paket A" | "Paket B" | "Paket C";
  kelasNama: string;
  tanggalMasuk: string | null;
  statusVervalDinas: VervalDinasStatus;
  catatanDinas: string | null;
  manualChecklist: ManualVervalChecklist;
  createdAt: string;
  updatedAt: string;
};

const MANUAL_VERVAL_KEY_PREFIX = "dinas_manual_verval:";
const DINAS_SCOPE_KEY_PREFIX = "dinas_scope:";
const regencyIdLookupCache = new Map<string, string | null>();

async function resolveOfficialRegencyIdByName(wilayah: string): Promise<string | null> {
  const target = normalizeKabupatenInfo(wilayah);
  if (!target) return null;
  const cacheKey = `${target.kind}:${target.core}`;
  if (regencyIdLookupCache.has(cacheKey)) {
    return regencyIdLookupCache.get(cacheKey) ?? null;
  }
  try {
    const provinces = await fetchRegionsFromSiput("provinces");
    // Search in small parallel batches so we find the regency quickly without overwhelming upstream
    const batchSize = 8;
    for (let i = 0; i < provinces.length; i += batchSize) {
      const batch = provinces.slice(i, i + batchSize);
      const results = await Promise.all(
        batch.map((prov) => fetchRegionsFromSiput("regencies", prov.id).catch(() => [])),
      );
      for (const regencies of results) {
        const found = regencies.find((r) => sameRegion(r.name, wilayah));
        if (found) {
          regencyIdLookupCache.set(cacheKey, found.id);
          return found.id;
        }
      }
    }
  } catch {
    // ignore upstream lookup error
  }
  regencyIdLookupCache.set(cacheKey, null);
  return null;
}

export type DinasScopeLevel = "KABID" | "PIC_DAPIL";

export type DinasAccountScope = {
  level: DinasScopeLevel;
  dapilNama: string | null;
  kecamatanList: string[];
  createdByAkunId?: string | null;
  updatedAt?: string;
};

export function dinasScopeSettingKey(akunId: string): string {
  return `${DINAS_SCOPE_KEY_PREFIX}${akunId}`;
}

export function sanitizeKecamatanList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim().replace(/\s+/g, " ").slice(0, 120);
    const norm = normalizeKecamatanName(trimmed);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    result.push(trimmed);
    if (result.length >= 100) break;
  }
  return result;
}

export function normalizeDinasAccountScope(raw: unknown): DinasAccountScope {
  const obj = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const level: DinasScopeLevel = obj.level === "PIC_DAPIL" ? "PIC_DAPIL" : "KABID";
  const dapilNama =
    typeof obj.dapilNama === "string" && obj.dapilNama.trim()
      ? obj.dapilNama.trim().slice(0, 100)
      : null;
  const kecamatanList = sanitizeKecamatanList(obj.kecamatanList);
  const createdByAkunId =
    typeof obj.createdByAkunId === "string" && obj.createdByAkunId.trim()
      ? obj.createdByAkunId.trim()
      : null;
  const updatedAt = typeof obj.updatedAt === "string" ? obj.updatedAt : undefined;
  return { level, dapilNama, kecamatanList, createdByAkunId, updatedAt };
}

export async function readDinasAccountScope(akunId: string): Promise<DinasAccountScope> {
  const row = await prisma.platformSetting
    .findUnique({ where: { key: dinasScopeSettingKey(akunId) }, select: { value: true } })
    .catch(() => null);
  if (!row?.value) {
    return { level: "KABID", dapilNama: null, kecamatanList: [] };
  }
  try {
    return normalizeDinasAccountScope(JSON.parse(row.value));
  } catch {
    return { level: "KABID", dapilNama: null, kecamatanList: [] };
  }
}

export async function writeDinasAccountScope(akunId: string, scope: DinasAccountScope): Promise<DinasAccountScope> {
  const normalized: DinasAccountScope = {
    level: scope.level === "PIC_DAPIL" ? "PIC_DAPIL" : "KABID",
    dapilNama: scope.dapilNama?.trim() ? scope.dapilNama.trim().slice(0, 100) : null,
    kecamatanList: sanitizeKecamatanList(scope.kecamatanList),
    createdByAkunId: scope.createdByAkunId ?? null,
    updatedAt: new Date().toISOString(),
  };
  const key = dinasScopeSettingKey(akunId);
  const value = JSON.stringify(normalized);
  await prisma.platformSetting.upsert({
    where: { key },
    create: { key, value },
    update: { value },
  });
  return normalized;
}

export async function deleteDinasAccountScope(akunId: string): Promise<void> {
  await prisma.platformSetting
    .deleteMany({ where: { key: dinasScopeSettingKey(akunId) } })
    .catch(() => undefined);
}

function manualVervalSettingKey(wilayah: string | null | undefined): string {
  const norm = (wilayah ?? "semua").trim().toLowerCase().replace(/[^a-z0-9]+/g, "_") || "semua";
  return `${MANUAL_VERVAL_KEY_PREFIX}${norm}`;
}

function cleanStr(value: unknown, maxLen: number): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLen);
}

function normalizePaketManual(value: unknown): "Paket A" | "Paket B" | "Paket C" {
  const raw = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (raw.includes("a") && !raw.includes("b") && !raw.includes("c")) return "Paket A";
  if (raw.includes("b") && !raw.includes("c")) return "Paket B";
  return "Paket C";
}

function normalizeManualChecklist(raw: unknown): ManualVervalChecklist {
  const obj = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  return {
    kk: obj.kk === true,
    aktaKtp: obj.aktaKtp === true,
    ijazah: obj.ijazah === true,
    suratPindah: obj.suratPindah === true,
  };
}

async function readManualDinasStudents(wilayah: string | null | undefined): Promise<ManualDinasStudentRecord[]> {
  const key = manualVervalSettingKey(wilayah);
  const row = await prisma.platformSetting
    .findUnique({ where: { key }, select: { value: true } })
    .catch(() => null);
  if (!row?.value) return [];
  try {
    const parsed = JSON.parse(row.value);
    if (!Array.isArray(parsed)) return [];
    return parsed as ManualDinasStudentRecord[];
  } catch {
    return [];
  }
}

async function writeManualDinasStudents(
  wilayah: string | null | undefined,
  records: ManualDinasStudentRecord[],
): Promise<void> {
  const key = manualVervalSettingKey(wilayah);
  const value = JSON.stringify(records);
  await prisma.platformSetting.upsert({
    where: { key },
    create: { key, value },
    update: { value },
  });
}

export type DinasContext = {
  akunId: string;
  nama: string;
  email: string | null;
  peran: "DINAS" | "MASTER_ADMIN";
  wilayahKabupaten: string | null;
  isSuperAdmin: boolean;
  level?: DinasScopeLevel;
  dapilNama?: string | null;
  kecamatanList?: string[];
};

export function resolveActiveCutoffDate(now = new Date()): { cutoffDate: Date; cutoffLabel: string } {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth(); // 0-based: 6 = July, 7 = August
  const cutoffYear = month >= 6 ? year : year - 1;
  return {
    cutoffDate: new Date(Date.UTC(cutoffYear, 7, 31, 23, 59, 59, 999)),
    cutoffLabel: `${cutoffYear}-08-31`,
  };
}

export function normalizeKabupatenInfo(raw: string | null | undefined): {
  kind: "kab" | "kota" | "any";
  core: string;
} | null {
  if (!raw) return null;
  let cleaned = raw.trim().toLowerCase().replace(/\s+/g, " ");
  if (!cleaned) return null;
  const parts = cleaned.split(",").map((p) => p.trim()).filter(Boolean);
  const kabPart = parts.find((p) => /^(?:kabupaten|kab\.?|kota)\b/i.test(p));
  if (kabPart) {
    cleaned = kabPart;
  } else if (parts.length > 1) {
    const nonKec = parts.find((p) => !/^(?:kecamatan|kec\.?)\b/i.test(p));
    if (nonKec) cleaned = nonKec;
  }
  let kind: "kab" | "kota" | "any" = "any";
  if (/^(?:kabupaten|kab\.?)\s+/.test(cleaned)) {
    kind = "kab";
    cleaned = cleaned.replace(/^(?:kabupaten|kab\.?)\s+/, "");
  } else if (/^kota\s+(?:adm\.?\s+|administrasi\s+)?/.test(cleaned)) {
    kind = "kota";
    cleaned = cleaned.replace(/^kota\s+(?:adm\.?\s+|administrasi\s+)?/, "");
  }
  cleaned = cleaned.replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
  if (!cleaned) return null;
  return { kind, core: cleaned };
}

export function sameRegion(a: string | null | undefined, b: string | null | undefined): boolean {
  const infoA = normalizeKabupatenInfo(a);
  const infoB = normalizeKabupatenInfo(b);
  if (!infoA || !infoB) return false;
  if (infoA.core !== infoB.core) return false;
  if (infoA.kind !== "any" && infoB.kind !== "any" && infoA.kind !== infoB.kind) return false;
  return true;
}

export function normalizeKecamatanName(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .trim()
    .toLowerCase()
    .replace(/^(?:kecamatan|kec\.?)\s+/i, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractKecamatanFromText(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const match = /\b(?:kecamatan|kec\.?)\s+([^,\n;]+)/i.exec(raw);
  if (!match?.[1]) return null;
  const extracted = match[1].trim().replace(/\s+/g, " ");
  return extracted || null;
}

export function resolveSchoolDistrictName(school: {
  districtName?: string | null;
  kabupatenKota?: string | null;
  alamatSekolah?: string | null;
}): string | null {
  if (school.districtName && school.districtName.trim()) {
    return school.districtName.trim();
  }
  return extractKecamatanFromText(school.kabupatenKota) ?? extractKecamatanFromText(school.alamatSekolah);
}

export function schoolMatchesKabupaten(
  school: { kabupatenKota?: string | null; regencyName?: string | null },
  targetWilayah: string | null | undefined,
): boolean {
  if (!targetWilayah) return true;
  return sameRegion(school.kabupatenKota, targetWilayah) || sameRegion(school.regencyName, targetWilayah);
}

export function isPicDapilContext(ctx: DinasContext): boolean {
  return !ctx.isSuperAdmin && ctx.level === "PIC_DAPIL";
}

export function schoolMatchesDinasScope(
  school: {
    kabupatenKota?: string | null;
    regencyName?: string | null;
    districtName?: string | null;
    alamatSekolah?: string | null;
  },
  ctx: DinasContext,
  effectiveWilayah?: string | null,
): boolean {
  const targetKab = effectiveWilayah !== undefined ? effectiveWilayah : (ctx.isSuperAdmin ? null : ctx.wilayahKabupaten);
  if (targetKab && !schoolMatchesKabupaten(school, targetKab)) {
    return false;
  }
  if (!isPicDapilContext(ctx)) return true;
  const allowedNorms = new Set((ctx.kecamatanList ?? []).map((k) => normalizeKecamatanName(k)).filter(Boolean));
  if (allowedNorms.size === 0) return false;
  const schoolDistrict = normalizeKecamatanName(resolveSchoolDistrictName(school));
  if (!schoolDistrict) return false;
  return allowedNorms.has(schoolDistrict);
}

function isAcceptedStatusVervalFilter(raw: string): boolean {
  const value = raw.trim().toUpperCase();
  return (
    value === "BELUM_LENGKAP" ||
    value === "SIAP_VERVAL" ||
    value === "TERVERIFIKASI_PKBM" ||
    value === "MENUNGGU_VERIFIKASI" ||
    value === "TERVERIFIKASI" ||
    value === "MASUK_DAPODIK"
  );
}

export function dinasRoutes(resolveDinas: (req: Request) => Promise<DinasContext | null>) {
  const router = Router();

  router.use(async (req, res, next) => {
    try {
      const ctx = await resolveDinas(req);
      if (!ctx) return res.status(401).json({ error: "Sesi Dinas Pendidikan tidak valid." });
      if (!ctx.isSuperAdmin && (!ctx.wilayahKabupaten || !ctx.wilayahKabupaten.trim())) {
        return res.status(403).json({ error: "Akun Dinas Pendidikan belum memiliki wilayah kabupaten/kota yang ditetapkan." });
      }
      res.locals.dinas = ctx;
      return next();
    } catch (error) {
      console.error("Gagal memeriksa sesi Dinas Pendidikan:", error);
      return res.status(503).json({ error: "Layanan Portal Dinas Pendidikan tidak tersedia." });
    }
  });

  // Catatan Kebijakan Kesetaraan: Portal Dinas murni memantau & memverifikasi kelayakan administrasi
  // (biodata Dapodik, cut-off tanggal masuk, dan 4 berkas dokumen), tanpa mengakses nilai/presensi KBM.
  router.get("/ringkasan", async (req, res) => {
    const ctx = res.locals.dinas as DinasContext;
    const requestedWilayah = typeof req.query.kabupaten === "string" ? req.query.kabupaten.trim() : "";
    const effectiveWilayah = ctx.isSuperAdmin ? (requestedWilayah || ctx.wilayahKabupaten || null) : ctx.wilayahKabupaten;

    try {
      const { cutoffDate, cutoffLabel } = resolveActiveCutoffDate();

      const now = new Date();
      const activeExpiryFilter = { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] };
      const targetRegionInfo = normalizeKabupatenInfo(effectiveWilayah);
      const regionFilter = targetRegionInfo
        ? {
            OR: [
              { kabupatenKota: { contains: targetRegionInfo.core, mode: "insensitive" as const } },
              { regencyName: { contains: targetRegionInfo.core, mode: "insensitive" as const } },
            ],
          }
        : null;
      const [allEligibleSchools, schools] = await Promise.all([
        ctx.isSuperAdmin
          ? prisma.sekolah.findMany({
              where: {
                status: "ACTIVE",
                ...activeExpiryFilter,
                izinVervalDinas: true,
                penerimaBosp: true,
              },
              select: { kabupatenKota: true, regencyName: true },
              orderBy: { kabupatenKota: "asc" },
              take: 1000,
            })
          : Promise.resolve([]),
        prisma.sekolah.findMany({
          where: {
            status: "ACTIVE",
            izinVervalDinas: true,
            penerimaBosp: true,
            AND: regionFilter ? [activeExpiryFilter, regionFilter] : [activeExpiryFilter],
          },
          select: {
            id: true,
            nama: true,
            npsn: true,
            slug: true,
            plan: true,
            kabupatenKota: true,
            regencyId: true,
            regencyName: true,
            districtId: true,
            districtName: true,
            alamatSekolah: true,
            izinVervalDinas: true,
            penerimaBosp: true,
            tanggalCutOffDapodik: true,
            totalSiswaDapodik: true,
          },
          orderBy: [{ nama: "asc" }, { id: "asc" }],
          take: 500,
        }),
      ]);

      const scopedSchools = schools.filter((s) => schoolMatchesDinasScope(s, ctx, effectiveWilayah));
      const schoolIds = scopedSchools.map((s) => s.id);

      const [students, kelasRows] = schoolIds.length
        ? await Promise.all([
            prisma.siswa.findMany({
              where: { sekolahId: { in: schoolIds }, status: "Aktif", calonPenerimaBosp: true },
              select: {
                id: true,
                sekolahId: true,
                kelasId: true,
                jenjang: true,
                tanggalMasuk: true,
                nik: true,
                noKk: true,
                namaIbu: true,
                namaIbuKandung: true,
                tempatLahir: true,
                tanggalLahir: true,
                jenisKelamin: true,
                alamatLengkap: true,
                desaKelurahan: true,
                kecamatan: true,
                sekolahAsal: true,
                nomorIjazahTerakhir: true,
                sumberDapodik: true,
                urlKk: true,
                urlAktaKtp: true,
                urlIjazah: true,
                urlSuratPindah: true,
                statusVerval: true,
                statusVervalDinas: true,
              },
            }),
            prisma.kelas.findMany({
              where: { sekolahId: { in: schoolIds } },
              select: { id: true, nama: true },
            }),
          ])
        : [[], []];

      const kelasMap = new Map(kelasRows.map((k) => [k.id, k.nama]));
      const studentsBySchool = new Map<string, typeof students>();
      for (const st of students) {
        if (!st.sekolahId) continue;
        const arr = studentsBySchool.get(st.sekolahId) ?? [];
        arr.push(st);
        studentsBySchool.set(st.sekolahId, arr);
      }

      let totalWargaBelajar = 0;
      let totalPaketA = 0;
      let totalPaketB = 0;
      let totalPaketC = 0;
      let totalCutoff = 0;
      let totalLolosVervalDinas = 0;
      let totalDapodik = 0;
      let totalBerkasLengkap = 0;
      let totalSelisihTanpaBerkas = 0;

      const pkbm = scopedSchools.map((school) => {
        const list = studentsBySchool.get(school.id) ?? [];
        let paketA = 0;
        let paketB = 0;
        let paketC = 0;
        let siswaMemenuhiCutoff = 0;
        let sumCompleteness = 0;
        let siapVerifikasiCount = 0;
        let terverifikasiPkbmCount = 0;
        let belumLengkapCount = 0;
        let lolosVervalDinas = 0;
        let perluPerbaikanCount = 0;
        let menungguDinasCount = 0;
        let berkasLengkap = 0;
        let tanpaBerkasCount = 0;
        let sumberDapodikCount = 0;

        for (const st of list) {
          const kelasNama = st.kelasId ? (kelasMap.get(st.kelasId) ?? null) : null;
          const paket = detectPaketCategory(st.jenjang, kelasNama);
          if (paket === "Paket A") paketA += 1;
          else if (paket === "Paket B") paketB += 1;
          else if (paket === "Paket C") paketC += 1;

          const effectiveSchoolCutoff = school.tanggalCutOffDapodik ?? cutoffDate;
          if (st.tanggalMasuk && st.tanggalMasuk.getTime() <= effectiveSchoolCutoff.getTime()) {
            siswaMemenuhiCutoff += 1;
          }

          if (st.sumberDapodik) sumberDapodikCount += 1;

          const completeness = computeVervalCompleteness(st);
          sumCompleteness += completeness.kelengkapanPersen;
          if (completeness.berkasLengkap) berkasLengkap += 1;
          if (completeness.tanpaBerkas) tanpaBerkasCount += 1;

          const normalizedPkbm = normalizeVervalStatus(st.statusVerval);
          if (normalizedPkbm === "SIAP_VERVAL") siapVerifikasiCount += 1;
          else if (normalizedPkbm === "TERVERIFIKASI_PKBM") terverifikasiPkbmCount += 1;
          else belumLengkapCount += 1;

          if (st.statusVervalDinas === "LOLOS_VERVAL") lolosVervalDinas += 1;
          else if (st.statusVervalDinas === "PERLU_PERBAIKAN") perluPerbaikanCount += 1;
          else menungguDinasCount += 1;
        }

        const totalSiswa = list.length;
        const pkbmTotalDapodik = sumberDapodikCount > 0
          ? sumberDapodikCount
          : Math.min(school.totalSiswaDapodik ?? 0, totalSiswa);
        const selisihTanpaBerkas = Math.max(0, pkbmTotalDapodik - berkasLengkap);

        totalWargaBelajar += totalSiswa;
        totalPaketA += paketA;
        totalPaketB += paketB;
        totalPaketC += paketC;
        totalCutoff += siswaMemenuhiCutoff;
        totalLolosVervalDinas += lolosVervalDinas;
        totalDapodik += pkbmTotalDapodik;
        totalBerkasLengkap += berkasLengkap;
        totalSelisihTanpaBerkas += selisihTanpaBerkas;

        return {
          id: school.id,
          nama: school.nama,
          npsn: school.npsn,
          slug: school.slug,
          plan: school.plan ?? "basic",
          kabupatenKota: school.regencyName || school.kabupatenKota,
          districtName: resolveSchoolDistrictName(school),
          totalSiswa,
          totalDapodik: pkbmTotalDapodik,
          totalSiswaDapodik: pkbmTotalDapodik,
          berkasLengkap,
          berkasLengkapCount: berkasLengkap,
          selisihTanpaBerkas,
          tanpaBerkasCount,
          paketA,
          paketB,
          paketC,
          siswaMemenuhiCutoff,
          belumLengkapCount,
          siapVerifikasiCount,
          terverifikasiPkbmCount,
          kelengkapanVervalPersen: totalSiswa ? Math.round(sumCompleteness / totalSiswa) : 0,
          lolosVervalDinas,
          lolosDinasCount: lolosVervalDinas,
          perluPerbaikanCount,
          menungguDinasCount,
          persentaseLolosDinas: totalSiswa ? Math.round((lolosVervalDinas / totalSiswa) * 100) : 0,
        };
      });

      const wilayahBuckets = new Map<string, { kind: "kab" | "kota" | "any"; label: string }>();
      for (const item of allEligibleSchools) {
        const label = (item.regencyName || item.kabupatenKota || "").trim();
        if (!label) continue;
        const info = normalizeKabupatenInfo(label);
        if (!info) continue;
        // Merge "any" (e.g. "KUNINGAN") into an existing "kab" (e.g. "Kabupaten Kuningan") for the same core,
        // while keeping explicit "kota" vs "kab" separate (e.g. "Kota Bandung" vs "Kabupaten Bandung").
        const exactKey = `${info.kind}:${info.core}`;
        const kabKey = `kab:${info.core}`;
        const anyKey = `any:${info.core}`;
        if (info.kind === "any" && wilayahBuckets.has(kabKey)) {
          continue;
        }
        if (info.kind === "kab" && wilayahBuckets.has(anyKey)) {
          wilayahBuckets.delete(anyKey);
        }
        const existing = wilayahBuckets.get(exactKey);
        if (!existing || (label.length > existing.label.length && /[a-z]/.test(label))) {
          wilayahBuckets.set(exactKey, { kind: info.kind, label });
        }
      }
      const availableWilayah = [...wilayahBuckets.values()]
        .map((v) => v.label)
        .sort((a, b) => a.localeCompare(b, "id"));

      return res.json({
        wilayah: effectiveWilayah ?? "Semua Wilayah",
        availableWilayah,
        cutoffDate: cutoffLabel,
        petugas: {
          nama: ctx.nama,
          peran: ctx.peran,
          isSuperAdmin: ctx.isSuperAdmin,
          level: ctx.isSuperAdmin ? "KABID" : (ctx.level ?? "KABID"),
          dapilNama: ctx.dapilNama ?? null,
          kecamatanList: ctx.kecamatanList ?? [],
        },
        kpi: {
          totalPkbm: pkbm.length,
          totalWargaBelajar,
          totalDapodik,
          totalDapodikTarik: totalDapodik,
          totalBerkasLengkap,
          totalSelisihTanpaBerkas,
          totalPaketA,
          totalPaketB,
          totalPaketC,
          totalCutoff,
          totalLolosVervalDinas,
          totalLolosDinas: totalLolosVervalDinas,
          persentaseLolosVerval: totalWargaBelajar ? Math.round((totalLolosVervalDinas / totalWargaBelajar) * 100) : 0,
        },
        pkbm,
      });
    } catch (error) {
      console.error("Gagal memuat ringkasan verval Dinas Pendidikan:", error);
      return res.status(503).json({ error: "Ringkasan Portal Dinas Pendidikan belum dapat dimuat." });
    }
  });

  router.get("/pkbm/:sekolahId/siswa", async (req, res) => {
    const ctx = res.locals.dinas as DinasContext;
    const sekolahId = req.params.sekolahId;
    const statusDinasFilter = typeof req.query.statusVervalDinas === "string" ? req.query.statusVervalDinas.trim() : "";
    const statusPkbmFilterRaw = typeof req.query.statusVerval === "string" ? req.query.statusVerval.trim() : "";
    const paketFilter = typeof req.query.paket === "string" ? req.query.paket.trim() : "";
    const searchRaw = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";

    if (statusDinasFilter && !VALID_STATUS_VERVAL_DINAS.has(statusDinasFilter as VervalDinasStatus)) {
      return res.status(400).json({ error: "Filter status verval Dinas tidak valid." });
    }
    if (statusPkbmFilterRaw && !isAcceptedStatusVervalFilter(statusPkbmFilterRaw)) {
      return res.status(400).json({ error: "Filter status verval PKBM tidak valid." });
    }
    const statusPkbmFilter = statusPkbmFilterRaw ? normalizeVervalStatus(statusPkbmFilterRaw) : null;

    try {
      const school = await prisma.sekolah.findUnique({
        where: { id: sekolahId },
        select: {
          id: true,
          nama: true,
          npsn: true,
          slug: true,
          kabupatenKota: true,
          regencyName: true,
          districtName: true,
          alamatSekolah: true,
          izinVervalDinas: true,
          penerimaBosp: true,
          tanggalCutOffDapodik: true,
          status: true,
          expiresAt: true,
        },
      });
      if (!school || !tenantAccessible(school) || !school.izinVervalDinas || school.penerimaBosp === false) {
        return res.status(404).json({ error: "PKBM tidak ditemukan, masa aktif berakhir, bukan penerima BOSP, atau tidak mengaktifkan akses verval Dinas." });
      }
      if (!ctx.isSuperAdmin && !schoolMatchesDinasScope(school, ctx)) {
        return res.status(403).json({
          error: isPicDapilContext(ctx)
            ? "PKBM ini berada di luar wilayah Dapil / kecamatan tugas Anda."
            : "PKBM ini berada di luar wilayah kabupaten/kota tugas Anda.",
        });
      }

      const { cutoffDate, cutoffLabel } = resolveActiveCutoffDate();
      const [students, kelasList] = await Promise.all([
        prisma.siswa.findMany({
          where: {
            sekolahId: school.id,
            status: "Aktif",
            calonPenerimaBosp: true,
            ...(statusDinasFilter ? { statusVervalDinas: statusDinasFilter } : {}),
          },
          select: {
            id: true,
            nisn: true,
            nama: true,
            kelasId: true,
            nik: true,
            noKk: true,
            tempatLahir: true,
            tanggalLahir: true,
            jenisKelamin: true,
            jenjang: true,
            tanggalMasuk: true,
            namaIbu: true,
            namaIbuKandung: true,
            alamatLengkap: true,
            desaKelurahan: true,
            kecamatan: true,
            sekolahAsal: true,
            npsnAsal: true,
            nomorIjazahTerakhir: true,
            sumberDapodik: true,
            urlKk: true,
            urlAktaKtp: true,
            urlIjazah: true,
            urlSuratPindah: true,
            statusVerval: true,
            catatanVerval: true,
            statusVervalDinas: true,
            catatanDinas: true,
          },
          orderBy: [{ nama: "asc" }, { id: "asc" }],
          take: 2000,
        }),
        prisma.kelas.findMany({
          where: { sekolahId: school.id },
          select: { id: true, nama: true },
        }),
      ]);

      const kelasMap = new Map(kelasList.map((k) => [k.id, k.nama]));
      const mapped = students
        .map((st) => {
          const kelasNama = st.kelasId ? (kelasMap.get(st.kelasId) ?? "Kelas") : "Belum ditempatkan";
          const paketKategori = detectPaketCategory(st.jenjang, kelasNama);
          const namaIbuKandung = st.namaIbuKandung ?? st.namaIbu ?? null;
          const completeness = computeVervalCompleteness({ ...st, namaIbuKandung });
          return {
            id: st.id,
            sumberVerval: "LMS" as const,
            pkbmNama: school.nama,
            pkbmNpsn: school.npsn ?? null,
            nisn: st.nisn,
            nama: st.nama,
            nik: st.nik ?? null,
            noKk: st.noKk ?? null,
            tempatLahir: st.tempatLahir ?? null,
            tanggalLahir: formatIsoDate(st.tanggalLahir),
            jenisKelamin: st.jenisKelamin ?? null,
            jenjang: st.jenjang ?? (paketKategori !== "Lainnya" ? paketKategori : null),
            paketKategori,
            kelasNama,
            tanggalMasuk: formatIsoDate(st.tanggalMasuk),
            memenuhiCutoff: Boolean(st.tanggalMasuk && st.tanggalMasuk.getTime() <= (school.tanggalCutOffDapodik ?? cutoffDate).getTime()),
            namaIbuKandung,
            alamatLengkap: st.alamatLengkap ?? null,
            desaKelurahan: st.desaKelurahan ?? null,
            kecamatan: st.kecamatan ?? null,
            sekolahAsal: st.sekolahAsal ?? null,
            npsnAsal: st.npsnAsal ?? null,
            nomorIjazahTerakhir: st.nomorIjazahTerakhir ?? null,
            sumberDapodik: Boolean(st.sumberDapodik),
            urlKk: st.urlKk ?? null,
            urlAktaKtp: st.urlAktaKtp ?? null,
            urlIjazah: st.urlIjazah ?? null,
            urlSuratPindah: st.urlSuratPindah ?? null,
            statusVerval: normalizeVervalStatus(st.statusVerval),
            catatanVerval: st.catatanVerval ?? null,
            statusVervalDinas: VALID_STATUS_VERVAL_DINAS.has(st.statusVervalDinas as VervalDinasStatus)
              ? st.statusVervalDinas
              : "MENUNGGU_DINAS",
            catatanDinas: st.catatanDinas ?? null,
            ...completeness,
          };
        })
        .filter((item) => {
          if (statusPkbmFilter && item.statusVerval !== statusPkbmFilter) return false;
          if (paketFilter && item.paketKategori !== paketFilter) return false;
          if (searchRaw) {
            const hay = `${item.nama} ${item.nisn} ${item.nik ?? ""}`.toLowerCase();
            if (!hay.includes(searchRaw)) return false;
          }
          return true;
        });

      return res.json({
        sekolah: {
          id: school.id,
          nama: school.nama,
          npsn: school.npsn,
          slug: school.slug,
          kabupatenKota: school.kabupatenKota,
        },
        cutoffDate: cutoffLabel,
        siswa: mapped,
      });
    } catch (error) {
      console.error("Gagal memuat nominatif verval PKBM untuk Dinas:", error);
      return res.status(503).json({ error: "Daftar siswa PKBM belum dapat dimuat." });
    }
  });

  router.patch("/siswa/:siswaId/verval", async (req, res) => {
    const ctx = res.locals.dinas as DinasContext;
    const siswaId = req.params.siswaId;
    const body = req.body;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return res.status(400).json({ error: "Payload verifikasi Dinas tidak valid." });
    }
    const statusVervalDinas = (body as Record<string, unknown>).statusVervalDinas;
    const catatanDinasRaw = (body as Record<string, unknown>).catatanDinas;

    if (typeof statusVervalDinas !== "string" || !VALID_STATUS_VERVAL_DINAS.has(statusVervalDinas as VervalDinasStatus)) {
      return res.status(400).json({ error: "Status verval Dinas harus MENUNGGU_DINAS, LOLOS_VERVAL, atau PERLU_PERBAIKAN." });
    }
    if (catatanDinasRaw !== undefined && catatanDinasRaw !== null && typeof catatanDinasRaw !== "string") {
      return res.status(400).json({ error: "Catatan Dinas tidak valid." });
    }
    const catatanDinas = typeof catatanDinasRaw === "string" ? catatanDinasRaw.trim() : "";
    if (catatanDinas.length > 500) {
      return res.status(400).json({ error: "Catatan Dinas maksimal 500 karakter." });
    }
    if (statusVervalDinas === "PERLU_PERBAIKAN" && !catatanDinas) {
      return res.status(400).json({ error: "Isi catatan perbaikan agar operator PKBM mengetahui berkas yang perlu diperbaiki." });
    }

    try {
      const target = await prisma.siswa.findUnique({
        where: { id: siswaId },
        select: {
          id: true,
          nama: true,
          nisn: true,
          sekolahId: true,
          calonPenerimaBosp: true,
          sekolah: {
            select: {
              id: true,
              status: true,
              expiresAt: true,
              kabupatenKota: true,
              regencyName: true,
              districtName: true,
              alamatSekolah: true,
              izinVervalDinas: true,
              penerimaBosp: true,
            },
          },
        },
      });
      if (
        !target ||
        !target.sekolah ||
        !tenantAccessible(target.sekolah) ||
        !target.sekolah.izinVervalDinas ||
        target.sekolah.penerimaBosp === false ||
        target.calonPenerimaBosp === false
      ) {
        return res.status(404).json({ error: "Siswa bukan calon penerima BOSP, atau PKBM tidak aktif / bukan penerima BOSP." });
      }
      if (!ctx.isSuperAdmin && !schoolMatchesDinasScope(target.sekolah, ctx)) {
        return res.status(403).json({
          error: isPicDapilContext(ctx)
            ? "Siswa ini berada di PKBM di luar wilayah Dapil / kecamatan tugas Anda."
            : "Siswa ini berada di PKBM di luar wilayah kabupaten/kota Anda.",
        });
      }

      const updated = await prisma.siswa.update({
        where: { id: target.id },
        data: {
          statusVervalDinas,
          catatanDinas: catatanDinas || null,
        },
        select: {
          id: true,
          nama: true,
          nisn: true,
          statusVervalDinas: true,
          catatanDinas: true,
        },
      });

      return res.json({
        message:
          statusVervalDinas === "LOLOS_VERVAL"
            ? `${updated.nama} dinyatakan Lolos Verval Dinas.`
            : statusVervalDinas === "PERLU_PERBAIKAN"
              ? `Permintaan perbaikan untuk ${updated.nama} dikirim ke operator PKBM.`
              : `Status verval Dinas untuk ${updated.nama} dikembalikan ke Menunggu Dinas.`,
        siswa: updated,
      });
    } catch (error) {
      console.error("Gagal memperbarui verval Dinas siswa:", error);
      return res.status(503).json({ error: "Status verval Dinas belum dapat disimpan." });
    }
  });

  // Jalur 2: Upload Manual Non-LMS (Data Siswa Saja, Berkas Manual/Fisik)
  router.get("/manual-siswa", async (req, res) => {
    const ctx = res.locals.dinas as DinasContext;
    const requestedWilayah = typeof req.query.kabupaten === "string" ? req.query.kabupaten.trim() : "";
    const effectiveWilayah = ctx.isSuperAdmin ? (requestedWilayah || ctx.wilayahKabupaten || "Semua Wilayah") : (ctx.wilayahKabupaten ?? "Semua Wilayah");
    try {
      const list = await readManualDinasStudents(effectiveWilayah);
      return res.json({ wilayah: effectiveWilayah, siswa: list });
    } catch (error) {
      console.error("Gagal memuat daftar siswa manual non-LMS Dinas:", error);
      return res.status(503).json({ error: "Daftar siswa upload manual Dinas belum dapat dimuat." });
    }
  });

  router.post("/manual-siswa/import", async (req, res) => {
    const ctx = res.locals.dinas as DinasContext;
    const body = req.body;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return res.status(400).json({ error: "Payload unggah manual siswa tidak valid." });
    }
    const payload = body as Record<string, unknown>;
    const requestedWilayah = cleanStr(payload.wilayah, 150);
    const effectiveWilayah = ctx.isSuperAdmin ? (requestedWilayah || ctx.wilayahKabupaten || "Semua Wilayah") : (ctx.wilayahKabupaten ?? "Semua Wilayah");
    const defaultPkbmNama = cleanStr(payload.pkbmNama, 200);
    const defaultPkbmNpsn = cleanStr(payload.pkbmNpsn, 30) || null;
    const rows = Array.isArray(payload.rows) ? payload.rows : [];
    if (rows.length === 0) {
      return res.status(400).json({ error: "Minimal 1 baris data siswa wajib diisi untuk diunggah." });
    }
    if (rows.length > 500) {
      return res.status(400).json({ error: "Maksimal 500 baris siswa dalam sekali unggah manual." });
    }

    const nowIso = new Date().toISOString();
    const added: ManualDinasStudentRecord[] = [];
    for (const raw of rows) {
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
      const r = raw as Record<string, unknown>;
      const nama = cleanStr(r.nama, 200);
      const nisn = cleanStr(r.nisn, 30);
      const pkbmNama = cleanStr(r.pkbmNama, 200) || defaultPkbmNama;
      if (!nama || !pkbmNama) continue;
      const paketKategori = normalizePaketManual(r.paketKategori ?? r.paket ?? r.jenjang);
      added.push({
        id: `manual-${crypto.randomUUID()}`,
        sumberVerval: "MANUAL_DINAS",
        wilayah: effectiveWilayah,
        pkbmNama,
        pkbmNpsn: cleanStr(r.pkbmNpsn, 30) || defaultPkbmNpsn,
        nisn: nisn || `MANUAL-${Date.now().toString().slice(-6)}`,
        nama,
        nik: cleanStr(r.nik, 30) || null,
        noKk: cleanStr(r.noKk, 30) || null,
        namaIbuKandung: cleanStr(r.namaIbuKandung, 200) || null,
        paketKategori,
        kelasNama: cleanStr(r.kelasNama, 80) || paketKategori,
        tanggalMasuk: cleanStr(r.tanggalMasuk, 20) || null,
        statusVervalDinas: "MENUNGGU_DINAS",
        catatanDinas: null,
        manualChecklist: { kk: false, aktaKtp: false, ijazah: false, suratPindah: false },
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }

    if (added.length === 0) {
      return res.status(400).json({ error: "Tidak ada baris valid. Pastikan minimal Nama Siswa dan Nama PKBM terisi." });
    }

    try {
      const existing = await readManualDinasStudents(effectiveWilayah);
      const merged = [...added, ...existing].slice(0, 3000);
      await writeManualDinasStudents(effectiveWilayah, merged);
      return res.status(201).json({
        message: `${added.length} peserta didik jalur Upload Manual Non-LMS berhasil ditambahkan.`,
        addedCount: added.length,
        siswa: merged,
      });
    } catch (error) {
      console.error("Gagal menyimpan siswa manual non-LMS Dinas:", error);
      return res.status(503).json({ error: "Data siswa manual Dinas belum dapat disimpan." });
    }
  });

  router.patch("/manual-siswa/:siswaId/verval", async (req, res) => {
    const ctx = res.locals.dinas as DinasContext;
    const siswaId = req.params.siswaId;
    const body = req.body;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return res.status(400).json({ error: "Payload verifikasi berkas manual tidak valid." });
    }
    const payload = body as Record<string, unknown>;
    const requestedWilayah = cleanStr(payload.wilayah, 150);
    const effectiveWilayah = ctx.isSuperAdmin ? (requestedWilayah || ctx.wilayahKabupaten || "Semua Wilayah") : (ctx.wilayahKabupaten ?? "Semua Wilayah");
    const statusVervalDinas = payload.statusVervalDinas;
    const catatanDinas = typeof payload.catatanDinas === "string" ? payload.catatanDinas.trim() : "";

    if (typeof statusVervalDinas !== "string" || !VALID_STATUS_VERVAL_DINAS.has(statusVervalDinas as VervalDinasStatus)) {
      return res.status(400).json({ error: "Status verval Dinas harus MENUNGGU_DINAS, LOLOS_VERVAL, atau PERLU_PERBAIKAN." });
    }
    if (catatanDinas.length > 500) {
      return res.status(400).json({ error: "Catatan Dinas maksimal 500 karakter." });
    }
    if (statusVervalDinas === "PERLU_PERBAIKAN" && !catatanDinas) {
      return res.status(400).json({ error: "Isi catatan perbaikan agar kekurangan berkas fisik tercatat jelas." });
    }

    try {
      const list = await readManualDinasStudents(effectiveWilayah);
      const idx = list.findIndex((item) => item.id === siswaId);
      if (idx === -1) {
        return res.status(404).json({ error: "Data siswa upload manual Dinas tidak ditemukan." });
      }
      const current = list[idx];
      const nextChecklist =
        payload.manualChecklist !== undefined
          ? normalizeManualChecklist(payload.manualChecklist)
          : current.manualChecklist;
      const updated: ManualDinasStudentRecord = {
        ...current,
        statusVervalDinas: statusVervalDinas as VervalDinasStatus,
        catatanDinas: catatanDinas || null,
        manualChecklist: nextChecklist,
        updatedAt: new Date().toISOString(),
      };
      list[idx] = updated;
      await writeManualDinasStudents(effectiveWilayah, list);

      return res.json({
        message:
          statusVervalDinas === "LOLOS_VERVAL"
            ? `${updated.nama} (Berkas Manual) berhasil diverifikasi.`
            : statusVervalDinas === "PERLU_PERBAIKAN"
              ? `Catatan perbaikan berkas manual untuk ${updated.nama} disimpan.`
              : `Status verval untuk ${updated.nama} dikembalikan ke Menunggu Verifikasi.`,
        siswa: updated,
      });
    } catch (error) {
      console.error("Gagal memperbarui verval manual Dinas:", error);
      return res.status(503).json({ error: "Status verval berkas manual belum dapat disimpan." });
    }
  });

  router.delete("/manual-siswa/:siswaId", async (req, res) => {
    const ctx = res.locals.dinas as DinasContext;
    const siswaId = req.params.siswaId;
    const requestedWilayah = typeof req.query.kabupaten === "string" ? req.query.kabupaten.trim() : "";
    const effectiveWilayah = ctx.isSuperAdmin ? (requestedWilayah || ctx.wilayahKabupaten || "Semua Wilayah") : (ctx.wilayahKabupaten ?? "Semua Wilayah");
    try {
      const list = await readManualDinasStudents(effectiveWilayah);
      const next = list.filter((item) => item.id !== siswaId);
      if (next.length === list.length) {
        return res.status(404).json({ error: "Data siswa manual tidak ditemukan." });
      }
      await writeManualDinasStudents(effectiveWilayah, next);
      return res.json({ message: "Data siswa manual Dinas dihapus.", siswa: next });
    } catch (error) {
      console.error("Gagal menghapus siswa manual Dinas:", error);
      return res.status(503).json({ error: "Data siswa manual belum dapat dihapus." });
    }
  });

  // Manajemen PIC Dapil & Pembagian Wilayah Kecamatan (Khusus Kabid / Admin Dinas Kabupaten & Super Admin)
  function requireKabidAccess(ctx: DinasContext): string | null {
    if (isPicDapilContext(ctx)) {
      return "Hanya Kabid / Admin Dinas Kabupaten yang dapat mengatur pembagian wilayah PIC Dapil.";
    }
    return null;
  }

  router.get("/pic-dapil", async (req, res) => {
    const ctx = res.locals.dinas as DinasContext;
    const denied = requireKabidAccess(ctx);
    if (denied) return res.status(403).json({ error: denied });
    const requestedWilayah = typeof req.query.kabupaten === "string" ? req.query.kabupaten.trim() : "";
    const effectiveWilayah = ctx.isSuperAdmin ? (requestedWilayah || ctx.wilayahKabupaten || null) : ctx.wilayahKabupaten;
    if (!effectiveWilayah) {
      return res.status(400).json({ error: "Pilih wilayah kabupaten/kota terlebih dahulu." });
    }

    try {
      const targetInfo = normalizeKabupatenInfo(effectiveWilayah);
      const [allDinasAccounts, schoolsInKab] = await Promise.all([
        prisma.akun.findMany({
          where: { peran: "DINAS" },
          select: { id: true, nama: true, email: true, wilayahKabupaten: true, aktif: true, createdAt: true },
          orderBy: [{ createdAt: "desc" }],
          take: 500,
        }),
        prisma.sekolah.findMany({
          where: {
            status: "ACTIVE",
            ...(targetInfo
              ? {
                  OR: [
                    { kabupatenKota: { contains: targetInfo.core, mode: "insensitive" } },
                    { regencyName: { contains: targetInfo.core, mode: "insensitive" } },
                  ],
                }
              : {}),
          },
          select: {
            id: true,
            nama: true,
            kabupatenKota: true,
            regencyId: true,
            regencyName: true,
            districtName: true,
            alamatSekolah: true,
          },
          take: 500,
        }),
      ]);

      const scopedAccounts = allDinasAccounts.filter((acc) => sameRegion(acc.wilayahKabupaten, effectiveWilayah));
      const scopedSchools = schoolsInKab.filter((s) => schoolMatchesKabupaten(s, effectiveWilayah));
      const scopes = await Promise.all(scopedAccounts.map((acc) => readDinasAccountScope(acc.id)));

      const picList = scopedAccounts.map((acc, idx) => {
        const scope = scopes[idx];
        const assignedNorms = new Set(scope.kecamatanList.map((k) => normalizeKecamatanName(k)));
        const pkbmCount =
          scope.level === "PIC_DAPIL"
            ? scopedSchools.filter((s) => assignedNorms.has(normalizeKecamatanName(resolveSchoolDistrictName(s)))).length
            : scopedSchools.length;
        return {
          id: acc.id,
          nama: acc.nama,
          email: acc.email,
          wilayahKabupaten: acc.wilayahKabupaten,
          aktif: acc.aktif,
          level: scope.level,
          dapilNama: scope.dapilNama,
          kecamatanList: scope.kecamatanList,
          pkbmCount,
          createdAt: acc.createdAt.toISOString(),
        };
      });

      const districtMap = new Map<string, string>();
      let sampleRegencyId = scopedSchools.find((s) => s.regencyId)?.regencyId ?? null;
      if (!sampleRegencyId && effectiveWilayah) {
        sampleRegencyId = await resolveOfficialRegencyIdByName(effectiveWilayah);
      }
      if (sampleRegencyId) {
        const officialDistricts = await fetchRegionsFromSiput("districts", sampleRegencyId).catch(() => []);
        for (const d of officialDistricts) {
          const norm = normalizeKecamatanName(d.name);
          if (norm && !districtMap.has(norm)) districtMap.set(norm, d.name);
        }
      }
      for (const s of scopedSchools) {
        const name = resolveSchoolDistrictName(s);
        const norm = normalizeKecamatanName(name);
        if (name && norm && !districtMap.has(norm)) districtMap.set(norm, name);
      }
      for (const scope of scopes) {
        for (const k of scope.kecamatanList) {
          const norm = normalizeKecamatanName(k);
          if (norm && !districtMap.has(norm)) districtMap.set(norm, k);
        }
      }

      const availableKecamatan = [...districtMap.values()].sort((a, b) => a.localeCompare(b, "id"));

      return res.json({
        wilayah: effectiveWilayah,
        totalPkbmKabupaten: scopedSchools.length,
        availableKecamatan,
        accounts: picList,
      });
    } catch (error) {
      console.error("Gagal memuat daftar PIC Dapil Dinas:", error);
      return res.status(503).json({ error: "Daftar PIC Dapil belum dapat dimuat." });
    }
  });

  router.post("/pic-dapil", async (req, res) => {
    const ctx = res.locals.dinas as DinasContext;
    const denied = requireKabidAccess(ctx);
    if (denied) return res.status(403).json({ error: denied });
    const body = req.body && typeof req.body === "object" && !Array.isArray(req.body)
      ? (req.body as Record<string, unknown>)
      : {};
    const requestedWilayah = cleanStr(body.wilayahKabupaten, 150);
    const effectiveWilayah = ctx.isSuperAdmin ? (requestedWilayah || ctx.wilayahKabupaten || "") : (ctx.wilayahKabupaten ?? "");
    if (!effectiveWilayah) {
      return res.status(400).json({ error: "Wilayah kabupaten/kota wajib ditentukan." });
    }

    const nama = cleanStr(body.nama, 200);
    const email = cleanStr(body.email, 254).toLowerCase();
    const password = typeof body.password === "string" ? body.password : "";
    const level: DinasScopeLevel = body.level === "KABID" ? "KABID" : "PIC_DAPIL";
    const dapilNama = cleanStr(body.dapilNama, 100) || (level === "PIC_DAPIL" ? "Dapil" : null);
    const kecamatanList = level === "PIC_DAPIL" ? sanitizeKecamatanList(body.kecamatanList) : [];

    if (
      nama.length < 2 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      !isValidPasswordLength(password)
    ) {
      return res.status(400).json({ error: "Periksa nama (min 2 karakter), email valid, dan password (6-1024 karakter)." });
    }
    if (level === "PIC_DAPIL" && kecamatanList.length === 0) {
      return res.status(400).json({ error: "Pilih minimal 1 kecamatan tugas untuk PIC Dapil." });
    }

    try {
      const passwordHash = await hashPassword(password);
      const created = await prisma.akun.create({
        data: {
          nama,
          email,
          wilayahKabupaten: effectiveWilayah,
          passwordHash,
          peran: "DINAS",
          aktif: true,
          wajibGantiPassword: false,
        },
        select: { id: true, nama: true, email: true, wilayahKabupaten: true, aktif: true, createdAt: true },
      });
      const scope = await writeDinasAccountScope(created.id, {
        level,
        dapilNama,
        kecamatanList,
        createdByAkunId: ctx.akunId,
      });

      return res.status(201).json({
        message: level === "PIC_DAPIL"
          ? `Akun PIC ${dapilNama ?? "Dapil"} (${created.nama}) berhasil dibuat untuk ${kecamatanList.length} kecamatan.`
          : `Akun Kabid Dinas (${created.nama}) berhasil dibuat untuk ${effectiveWilayah}.`,
        account: {
          id: created.id,
          nama: created.nama,
          email: created.email,
          wilayahKabupaten: created.wilayahKabupaten,
          aktif: created.aktif,
          level: scope.level,
          dapilNama: scope.dapilNama,
          kecamatanList: scope.kecamatanList,
          createdAt: created.createdAt.toISOString(),
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return res.status(409).json({ error: "Email sudah terdaftar pada sistem." });
      }
      console.error("Gagal membuat akun PIC Dapil:", error);
      return res.status(503).json({ error: "Akun PIC Dapil belum dapat dibuat." });
    }
  });

  router.patch("/pic-dapil/:akunId", async (req, res) => {
    const ctx = res.locals.dinas as DinasContext;
    const denied = requireKabidAccess(ctx);
    if (denied) return res.status(403).json({ error: denied });
    const targetId = req.params.akunId;
    const body = req.body && typeof req.body === "object" && !Array.isArray(req.body)
      ? (req.body as Record<string, unknown>)
      : {};

    try {
      const target = await prisma.akun.findUnique({
        where: { id: targetId },
        select: { id: true, nama: true, email: true, peran: true, wilayahKabupaten: true, aktif: true, createdAt: true },
      });
      if (!target || target.peran !== "DINAS") {
        return res.status(404).json({ error: "Akun Dinas / PIC Dapil tidak ditemukan." });
      }
      if (!ctx.isSuperAdmin && !sameRegion(target.wilayahKabupaten, ctx.wilayahKabupaten)) {
        return res.status(403).json({ error: "Anda tidak dapat mengubah akun Dinas dari kabupaten/kota lain." });
      }

      const currentScope = await readDinasAccountScope(target.id);
      const nextLevel: DinasScopeLevel =
        body.level === "KABID" || body.level === "PIC_DAPIL" ? body.level : currentScope.level;
      const nextDapilNama =
        body.dapilNama !== undefined
          ? (cleanStr(body.dapilNama, 100) || null)
          : currentScope.dapilNama;
      const nextKecamatanList =
        nextLevel === "PIC_DAPIL"
          ? (body.kecamatanList !== undefined ? sanitizeKecamatanList(body.kecamatanList) : currentScope.kecamatanList)
          : [];

      if (nextLevel === "PIC_DAPIL" && nextKecamatanList.length === 0) {
        return res.status(400).json({ error: "PIC Dapil wajib memiliki minimal 1 kecamatan tugas." });
      }

      const updateData: Prisma.AkunUpdateInput = {};
      if (typeof body.nama === "string" && body.nama.trim().length >= 2) {
        updateData.nama = body.nama.trim().slice(0, 200);
      }
      if (typeof body.aktif === "boolean") {
        if (target.id === ctx.akunId && body.aktif === false) {
          return res.status(400).json({ error: "Anda tidak dapat menonaktifkan akun sendiri." });
        }
        updateData.aktif = body.aktif;
      }
      if (typeof body.password === "string" && body.password.length > 0) {
        if (!isValidPasswordLength(body.password)) {
          return res.status(400).json({ error: "Password baru harus 6-1024 karakter." });
        }
        updateData.passwordHash = await hashPassword(body.password);
      }

      const updated = Object.keys(updateData).length > 0
        ? await prisma.akun.update({
            where: { id: target.id },
            data: updateData,
            select: { id: true, nama: true, email: true, wilayahKabupaten: true, aktif: true, createdAt: true },
          })
        : target;

      if (updateData.aktif === false) {
        await prisma.sesiAkun.updateMany({ where: { akunId: target.id, revokedAt: null }, data: { revokedAt: new Date() } }).catch(() => undefined);
      }

      const savedScope = await writeDinasAccountScope(target.id, {
        level: nextLevel,
        dapilNama: nextLevel === "PIC_DAPIL" ? nextDapilNama : null,
        kecamatanList: nextKecamatanList,
        createdByAkunId: currentScope.createdByAkunId ?? ctx.akunId,
      });

      return res.json({
        message: `Pembagian wilayah & akun ${updated.nama} berhasil diperbarui.`,
        account: {
          id: updated.id,
          nama: updated.nama,
          email: updated.email,
          wilayahKabupaten: updated.wilayahKabupaten,
          aktif: updated.aktif,
          level: savedScope.level,
          dapilNama: savedScope.dapilNama,
          kecamatanList: savedScope.kecamatanList,
          createdAt: updated.createdAt.toISOString(),
        },
      });
    } catch (error) {
      console.error("Gagal memperbarui akun PIC Dapil:", error);
      return res.status(503).json({ error: "Akun PIC Dapil belum dapat diperbarui." });
    }
  });

  router.delete("/pic-dapil/:akunId", async (req, res) => {
    const ctx = res.locals.dinas as DinasContext;
    const denied = requireKabidAccess(ctx);
    if (denied) return res.status(403).json({ error: denied });
    const targetId = req.params.akunId;
    if (targetId === ctx.akunId) {
      return res.status(400).json({ error: "Anda tidak dapat menghapus akun sendiri." });
    }

    try {
      const target = await prisma.akun.findUnique({
        where: { id: targetId },
        select: { id: true, nama: true, peran: true, wilayahKabupaten: true },
      });
      if (!target || target.peran !== "DINAS") {
        return res.status(404).json({ error: "Akun PIC Dapil tidak ditemukan." });
      }
      if (!ctx.isSuperAdmin && !sameRegion(target.wilayahKabupaten, ctx.wilayahKabupaten)) {
        return res.status(403).json({ error: "Anda tidak dapat menghapus akun Dinas dari kabupaten/kota lain." });
      }

      await prisma.sesiAkun.deleteMany({ where: { akunId: target.id } }).catch(() => undefined);
      await prisma.akun.delete({ where: { id: target.id } });
      await deleteDinasAccountScope(target.id);

      return res.json({ success: true, message: `Akun PIC Dapil ${target.nama} berhasil dihapus.` });
    } catch (error) {
      console.error("Gagal menghapus akun PIC Dapil:", error);
      return res.status(503).json({ error: "Akun PIC Dapil belum dapat dihapus." });
    }
  });

  return router;
}
