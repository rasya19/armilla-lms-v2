import { prisma } from "./db.js";
import {
  getCanonicalSubjectName,
  getDefaultSubjectsForJenjang,
  normalizeSubjectKey,
  type SubjectJenjangFilter,
} from "./default-subjects.js";

export type CurriculumProgram = "PAKET_A" | "PAKET_B" | "PAKET_C_IPA" | "PAKET_C_IPS";

export const ALL_CURRICULUM_PROGRAMS: CurriculumProgram[] = [
  "PAKET_A",
  "PAKET_B",
  "PAKET_C_IPA",
  "PAKET_C_IPS",
];

export type ClassCurriculumOverride = {
  program?: CurriculumProgram | "AUTO";
  disabledMapelIds?: string[];
  enabledMapelIds?: string[];
};

export type SchoolCurriculumConfig = {
  enabledPrograms: CurriculumProgram[];
  disabledMapelIds: string[];
  classOverrides: Record<string, ClassCurriculumOverride>;
  hideOutOfScopeData: boolean;
  archivedOutOfScopeAt: string | null;
  configured: boolean;
  updatedAt: string;
};

export type OutOfScopeSummary = {
  outOfScopeMapels: Array<{ id: string; nama: string }>;
  jadwalCount: number;
  materiCount: number;
  tugasCount: number;
  draftNilaiCount: number;
  finalNilaiCount: number;
  totalAffected: number;
};

export function schoolCurriculumConfigKey(sekolahId: string): string {
  return `school_curriculum_config:${sekolahId}`;
}

export function createDefaultCurriculumConfig(): SchoolCurriculumConfig {
  return {
    enabledPrograms: [...ALL_CURRICULUM_PROGRAMS],
    disabledMapelIds: [],
    classOverrides: {},
    hideOutOfScopeData: false,
    archivedOutOfScopeAt: null,
    configured: false,
    updatedAt: new Date(0).toISOString(),
  };
}

function sanitizeProgramList(raw: unknown): CurriculumProgram[] {
  if (!Array.isArray(raw)) return [...ALL_CURRICULUM_PROGRAMS];
  const valid = new Set<CurriculumProgram>();
  for (const item of raw) {
    if (
      item === "PAKET_A" ||
      item === "PAKET_B" ||
      item === "PAKET_C_IPA" ||
      item === "PAKET_C_IPS"
    ) {
      valid.add(item);
    }
  }
  return valid.size > 0 ? Array.from(valid) : [...ALL_CURRICULUM_PROGRAMS];
}

function sanitizeIdArray(raw: unknown, max = 500): string[] {
  if (!Array.isArray(raw)) return [];
  const out = new Set<string>();
  for (const item of raw) {
    if (typeof item === "string" && item.trim() && item.trim().length <= 100) {
      out.add(item.trim());
      if (out.size >= max) break;
    }
  }
  return Array.from(out);
}

export function sanitizeSchoolCurriculumConfig(raw: unknown): SchoolCurriculumConfig {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return createDefaultCurriculumConfig();
  }
  const obj = raw as Record<string, unknown>;
  const enabledPrograms = sanitizeProgramList(obj.enabledPrograms);
  const disabledMapelIds = sanitizeIdArray(obj.disabledMapelIds);
  const classOverrides: Record<string, ClassCurriculumOverride> = {};
  if (obj.classOverrides && typeof obj.classOverrides === "object" && !Array.isArray(obj.classOverrides)) {
    for (const [kelasId, val] of Object.entries(obj.classOverrides as Record<string, unknown>)) {
      if (!kelasId.trim() || kelasId.length > 100 || !val || typeof val !== "object" || Array.isArray(val)) continue;
      const ov = val as Record<string, unknown>;
      const program: CurriculumProgram | "AUTO" =
        ov.program === "PAKET_A" ||
        ov.program === "PAKET_B" ||
        ov.program === "PAKET_C_IPA" ||
        ov.program === "PAKET_C_IPS"
          ? ov.program
          : "AUTO";
      const ovDisabled = sanitizeIdArray(ov.disabledMapelIds, 200);
      const ovEnabled = sanitizeIdArray(ov.enabledMapelIds, 200);
      if (program !== "AUTO" || ovDisabled.length > 0 || ovEnabled.length > 0) {
        classOverrides[kelasId.trim()] = {
          ...(program !== "AUTO" ? { program } : {}),
          ...(ovDisabled.length > 0 ? { disabledMapelIds: ovDisabled } : {}),
          ...(ovEnabled.length > 0 ? { enabledMapelIds: ovEnabled } : {}),
        };
      }
    }
  }
  return {
    enabledPrograms,
    disabledMapelIds,
    classOverrides,
    hideOutOfScopeData: obj.hideOutOfScopeData === true,
    archivedOutOfScopeAt: typeof obj.archivedOutOfScopeAt === "string" ? obj.archivedOutOfScopeAt : null,
    configured: obj.configured !== false,
    updatedAt: typeof obj.updatedAt === "string" ? obj.updatedAt : new Date().toISOString(),
  };
}

export async function readSchoolCurriculumConfig(sekolahId: string): Promise<SchoolCurriculumConfig> {
  try {
    const row = await prisma.platformSetting.findUnique({
      where: { key: schoolCurriculumConfigKey(sekolahId) },
      select: { value: true },
    });
    if (!row?.value) return createDefaultCurriculumConfig();
    return sanitizeSchoolCurriculumConfig(JSON.parse(row.value));
  } catch {
    return createDefaultCurriculumConfig();
  }
}

export async function saveSchoolCurriculumConfig(
  sekolahId: string,
  input: unknown,
): Promise<SchoolCurriculumConfig> {
  const sanitized = sanitizeSchoolCurriculumConfig(input);
  const next: SchoolCurriculumConfig = {
    ...sanitized,
    configured: true,
    updatedAt: new Date().toISOString(),
  };
  const key = schoolCurriculumConfigKey(sekolahId);
  await prisma.platformSetting.upsert({
    where: { key },
    create: { key, value: JSON.stringify(next) },
    update: { value: JSON.stringify(next) },
  });
  return next;
}

// Build canonical subject key sets per program
const PROGRAM_SUBJECT_KEYS: Record<CurriculumProgram, Set<string>> = {
  PAKET_A: new Set(getDefaultSubjectsForJenjang("PAKET_A").map((s) => normalizeSubjectKey(s.nama))),
  PAKET_B: new Set(getDefaultSubjectsForJenjang("PAKET_B").map((s) => normalizeSubjectKey(s.nama))),
  PAKET_C_IPA: new Set(getDefaultSubjectsForJenjang("PAKET_C_IPA").map((s) => normalizeSubjectKey(s.nama))),
  PAKET_C_IPS: new Set(getDefaultSubjectsForJenjang("PAKET_C_IPS").map((s) => normalizeSubjectKey(s.nama))),
};

const ALL_KNOWN_PRESET_KEYS = new Set<string>([
  ...PROGRAM_SUBJECT_KEYS.PAKET_A,
  ...PROGRAM_SUBJECT_KEYS.PAKET_B,
  ...PROGRAM_SUBJECT_KEYS.PAKET_C_IPA,
  ...PROGRAM_SUBJECT_KEYS.PAKET_C_IPS,
]);

export function detectProgramFromClassName(
  kelasNama: string | null | undefined,
  enabledPrograms: CurriculumProgram[],
): CurriculumProgram | null {
  const lower = (kelasNama ?? "").toLowerCase();
  if (/\bpaket\s*a\b/.test(lower) || /\bkelas\s*[1-6]\b/.test(lower)) return "PAKET_A";
  if (/\bpaket\s*b\b/.test(lower) || /\bkelas\s*[7-9]\b/.test(lower)) return "PAKET_B";
  if (/\bpaket\s*c\b/.test(lower) || /\bkelas\s*1[0-2]\b/.test(lower)) {
    if (/\bipa\b/.test(lower)) return "PAKET_C_IPA";
    if (/\bips\b/.test(lower)) return "PAKET_C_IPS";
    const hasIpa = enabledPrograms.includes("PAKET_C_IPA");
    const hasIps = enabledPrograms.includes("PAKET_C_IPS");
    if (hasIps && !hasIpa) return "PAKET_C_IPS";
    if (hasIpa && !hasIps) return "PAKET_C_IPA";
    return null;
  }
  return null;
}

export function subjectMatchesPrograms(mapelNama: string, programs: CurriculumProgram[]): boolean {
  const key = normalizeSubjectKey(getCanonicalSubjectName(mapelNama));
  if (!key) return true;
  // Custom school-created subjects not in standard presets are allowed unless explicitly toggled off
  if (!ALL_KNOWN_PRESET_KEYS.has(key)) return true;
  return programs.some((prog) => PROGRAM_SUBJECT_KEYS[prog].has(key));
}

export function computePresetDisabledMapelIds(
  mapelList: Array<{ id: string; nama: string }>,
  enabledPrograms: CurriculumProgram[],
): string[] {
  return mapelList
    .filter((m) => !subjectMatchesPrograms(m.nama, enabledPrograms))
    .map((m) => m.id);
}

export function isSubjectActiveInCurriculum(
  config: SchoolCurriculumConfig,
  mapel: { id: string; nama: string },
  kelas?: { id?: string | null; nama?: string | null } | null,
): boolean {
  const kelasId = kelas?.id?.trim() || "";
  const override = kelasId ? config.classOverrides[kelasId] : undefined;

  if (override?.enabledMapelIds?.includes(mapel.id)) return true;
  if (override?.disabledMapelIds?.includes(mapel.id)) return false;

  if (config.disabledMapelIds.includes(mapel.id)) return false;

  if (!config.configured) return true;

  if (override?.program && override.program !== "AUTO") {
    return subjectMatchesPrograms(mapel.nama, [override.program]);
  }

  if (kelas?.nama) {
    const detected = detectProgramFromClassName(kelas.nama, config.enabledPrograms);
    if (detected) {
      if (!config.enabledPrograms.includes(detected)) return false;
      return subjectMatchesPrograms(mapel.nama, [detected]);
    }
  }

  return subjectMatchesPrograms(mapel.nama, config.enabledPrograms);
}

export function filterActiveMapelsByCurriculum<T extends { id: string; nama: string }>(
  config: SchoolCurriculumConfig,
  mapelList: T[],
  kelas?: { id?: string | null; nama?: string | null } | null,
): T[] {
  if (!config.configured && config.disabledMapelIds.length === 0 && Object.keys(config.classOverrides).length === 0) {
    return mapelList;
  }
  return mapelList.filter((m) => isSubjectActiveInCurriculum(config, m, kelas));
}

export function resolveActivePaketCTrack(config: SchoolCurriculumConfig): "IPA" | "IPS" | null {
  const hasIpa = config.enabledPrograms.includes("PAKET_C_IPA");
  const hasIps = config.enabledPrograms.includes("PAKET_C_IPS");
  if (hasIps && !hasIpa) return "IPS";
  if (hasIpa && !hasIps) return "IPA";
  return null;
}

export async function detectOutOfScopeCurriculumData(
  sekolahId: string,
  configOverride?: SchoolCurriculumConfig,
): Promise<OutOfScopeSummary> {
  const config = configOverride ?? (await readSchoolCurriculumConfig(sekolahId));
  const mapelList = await prisma.mapel.findMany({
    where: { sekolahId },
    select: { id: true, nama: true },
    orderBy: { nama: "asc" },
    take: 500,
  });

  const outOfScopeMapels = mapelList.filter((m) => !isSubjectActiveInCurriculum(config, m, null));
  if (outOfScopeMapels.length === 0) {
    return {
      outOfScopeMapels: [],
      jadwalCount: 0,
      materiCount: 0,
      tugasCount: 0,
      draftNilaiCount: 0,
      finalNilaiCount: 0,
      totalAffected: 0,
    };
  }

  const outIds = outOfScopeMapels.map((m) => m.id);
  const [jadwalCount, materiCount, tugasCount, nilaiRows, extraSettings] = await Promise.all([
    prisma.jadwalPelajaran.count({ where: { sekolahId, mapelId: { in: outIds } } }),
    prisma.materiAjar.count({ where: { sekolahId, mapelId: { in: outIds } } }),
    prisma.tugas.count({ where: { sekolahId, mapelId: { in: outIds } } }),
    prisma.nilai.findMany({
      where: { sekolahId, mapelId: { in: outIds } },
      select: { id: true, siswaId: true, tahunAjaranId: true },
    }),
    prisma.platformSetting.findMany({
      where: { key: { startsWith: `raport_extra:${sekolahId}:` } },
      select: { key: true, value: true },
    }),
  ]);

  const lockedStudentYears = new Set<string>();
  for (const row of extraSettings) {
    try {
      const parsed = JSON.parse(row.value) as { workflowStatus?: string };
      if (parsed.workflowStatus === "SIAP_CETAK") {
        const parts = row.key.split(":");
        if (parts.length >= 4) lockedStudentYears.add(`${parts[2]}::${parts[3]}`);
      }
    } catch {
      // ignore malformed setting
    }
  }

  let draftNilaiCount = 0;
  let finalNilaiCount = 0;
  for (const n of nilaiRows) {
    const key = `${n.tahunAjaranId ?? ""}::${n.siswaId}`;
    if (lockedStudentYears.has(key)) finalNilaiCount += 1;
    else draftNilaiCount += 1;
  }

  return {
    outOfScopeMapels,
    jadwalCount,
    materiCount,
    tugasCount,
    draftNilaiCount,
    finalNilaiCount,
    totalAffected: jadwalCount + materiCount + tugasCount + draftNilaiCount,
  };
}

export async function resolveOutOfScopeCurriculumData(
  sekolahId: string,
  action: "hide" | "archive",
): Promise<{
  config: SchoolCurriculumConfig;
  summary: OutOfScopeSummary;
  archivedJadwalCount: number;
  message: string;
}> {
  const current = await readSchoolCurriculumConfig(sekolahId);
  const before = await detectOutOfScopeCurriculumData(sekolahId, current);
  let archivedJadwalCount = 0;

  if (action === "archive" && before.outOfScopeMapels.length > 0) {
    const outIds = before.outOfScopeMapels.map((m) => m.id);
    // Hapus hanya jadwal pelajaran di luar peminatan; nilai final/terkunci dan data historis TIDAK dihapus
    const del = await prisma.jadwalPelajaran.deleteMany({
      where: { sekolahId, mapelId: { in: outIds } },
    });
    archivedJadwalCount = del.count;
  }

  const nextConfig = await saveSchoolCurriculumConfig(sekolahId, {
    ...current,
    hideOutOfScopeData: true,
    archivedOutOfScopeAt: action === "archive" ? new Date().toISOString() : current.archivedOutOfScopeAt,
  });

  const summary = await detectOutOfScopeCurriculumData(sekolahId, nextConfig);
  const message =
    action === "archive"
      ? `Data di luar peminatan berhasil diarsipkan (${archivedJadwalCount} jadwal dibersihkan; ${summary.finalNilaiCount} nilai final/terkunci tetap aman dan tampilan aktif sudah disaring).`
      : `Mapel dan data di luar peminatan kini disembunyikan otomatis dari tampilan aktif Jadwal KBM, Tugas/Materi, dan E-Rapor tanpa menghapus data lama.`;

  return { config: nextConfig, summary, archivedJadwalCount, message };
}

export type { SubjectJenjangFilter };
