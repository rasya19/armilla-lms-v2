import { useEffect, useState } from "react";
import { getCached, setCached } from "./schoolCache";
import { fetchWithTimeout, isCallerAborted } from "./fetchWithTimeout";

export type SubjectJenjang = "PAKET_A" | "PAKET_B" | "PAKET_C_IPA" | "PAKET_C_IPS";
export type SubjectJenjangFilter = "ALL" | SubjectJenjang;

export type SubjectCatalogEntry = {
  nama: string;
  jenjang: SubjectJenjang[];
  aliases: string[];
};

export const SUBJECT_JENJANG_OPTIONS: Array<{ value: SubjectJenjangFilter; label: string; shortLabel: string }> = [
  { value: "ALL", label: "Semua (Paket A, B, C)", shortLabel: "Semua" },
  { value: "PAKET_A", label: "Paket A (Setara SD)", shortLabel: "Paket A" },
  { value: "PAKET_B", label: "Paket B (Setara SMP)", shortLabel: "Paket B" },
  { value: "PAKET_C_IPA", label: "Paket C — IPA (Setara SMA)", shortLabel: "Paket C IPA" },
  { value: "PAKET_C_IPS", label: "Paket C — IPS (Setara SMA)", shortLabel: "Paket C IPS" },
];

export const KESETARAAN_SUBJECT_CATALOG: SubjectCatalogEntry[] = [
  {
    nama: "Pendidikan Agama dan Budi Pekerti",
    jenjang: ["PAKET_A", "PAKET_B", "PAKET_C_IPA", "PAKET_C_IPS"],
    aliases: ["pendidikan agama", "pendidikan agama islam", "pendidikan agama islam pai", "pai", "pabp", "agama"],
  },
  {
    nama: "Pendidikan Pancasila",
    jenjang: ["PAKET_A", "PAKET_B", "PAKET_C_IPA", "PAKET_C_IPS"],
    aliases: ["ppkn", "pkn", "pendidikan pancasila ppkn", "pendidikan pancasila dan kewarganegaraan", "pendidikan kewarganegaraan"],
  },
  {
    nama: "Bahasa Indonesia",
    jenjang: ["PAKET_A", "PAKET_B", "PAKET_C_IPA", "PAKET_C_IPS"],
    aliases: ["b indonesia", "bindo", "b indo", "bahasa indo"],
  },
  {
    nama: "Matematika",
    jenjang: ["PAKET_A", "PAKET_B", "PAKET_C_IPA", "PAKET_C_IPS"],
    aliases: ["mtk", "mat", "matematika umum"],
  },
  {
    nama: "Ilmu Pengetahuan Alam (IPA)",
    jenjang: ["PAKET_A", "PAKET_B"],
    aliases: ["ipa", "ilmu pengetahuan alam", "ipas", "ilmu pengetahuan alam dan sosial"],
  },
  {
    nama: "Ilmu Pengetahuan Sosial (IPS)",
    jenjang: ["PAKET_A", "PAKET_B"],
    aliases: ["ips", "ilmu pengetahuan sosial"],
  },
  {
    nama: "Bahasa Inggris",
    jenjang: ["PAKET_B", "PAKET_C_IPA", "PAKET_C_IPS"],
    aliases: ["b inggris", "bing", "b ing", "english"],
  },
  {
    nama: "Seni dan Budaya",
    jenjang: ["PAKET_A", "PAKET_B", "PAKET_C_IPA", "PAKET_C_IPS"],
    aliases: ["seni budaya", "sbdp", "seni rupa", "seni musik", "seni"],
  },
  {
    nama: "Pendidikan Jasmani, Olahraga, dan Kesehatan (PJOK)",
    jenjang: ["PAKET_A", "PAKET_B", "PAKET_C_IPA", "PAKET_C_IPS"],
    aliases: ["pjok", "penjaskes", "penjas", "olahraga", "pendidikan jasmani olahraga dan kesehatan"],
  },
  {
    nama: "Sejarah",
    jenjang: ["PAKET_C_IPA", "PAKET_C_IPS"],
    aliases: ["sejarah indonesia", "sejarah peminatan"],
  },
  {
    nama: "Fisika",
    jenjang: ["PAKET_C_IPA"],
    aliases: ["fisika peminatan"],
  },
  {
    nama: "Kimia",
    jenjang: ["PAKET_C_IPA"],
    aliases: ["kimia peminatan"],
  },
  {
    nama: "Biologi",
    jenjang: ["PAKET_C_IPA"],
    aliases: ["biologi peminatan"],
  },
  {
    nama: "Ekonomi",
    jenjang: ["PAKET_C_IPS"],
    aliases: ["ekonomi peminatan"],
  },
  {
    nama: "Sosiologi",
    jenjang: ["PAKET_C_IPS"],
    aliases: ["sosiologi peminatan"],
  },
  {
    nama: "Geografi",
    jenjang: ["PAKET_C_IPS"],
    aliases: ["geografi peminatan"],
  },
  {
    nama: "Informatika",
    jenjang: ["PAKET_B", "PAKET_C_IPA", "PAKET_C_IPS"],
    aliases: ["tik", "informatika tik", "teknologi informasi dan komunikasi", "teknologi informasi dan komunikasi tik"],
  },
  {
    nama: "Pemberdayaan",
    jenjang: ["PAKET_A", "PAKET_B", "PAKET_C_IPA", "PAKET_C_IPS"],
    aliases: ["program pemberdayaan", "pemberdayaan masyarakat"],
  },
  {
    nama: "Keterampilan",
    jenjang: ["PAKET_A", "PAKET_B", "PAKET_C_IPA", "PAKET_C_IPS"],
    aliases: ["prakarya", "prakarya dan kewirausahaan", "prakarya kewirausahaan", "keterampilan vokasi", "keterampilan fungsional"],
  },
];

export const FALLBACK_KESETARAAN_SUBJECTS: string[] = KESETARAAN_SUBJECT_CATALOG.map((item) => item.nama);

function normalizeSubjectKey(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const SUBJECT_LOOKUP_MAP = new Map<string, SubjectJenjang[]>();
for (const entry of KESETARAAN_SUBJECT_CATALOG) {
  SUBJECT_LOOKUP_MAP.set(normalizeSubjectKey(entry.nama), entry.jenjang);
  for (const alias of entry.aliases) {
    SUBJECT_LOOKUP_MAP.set(normalizeSubjectKey(alias), entry.jenjang);
  }
}

export function getSubjectJenjangList(subjectName: string): SubjectJenjang[] {
  return SUBJECT_LOOKUP_MAP.get(normalizeSubjectKey(subjectName)) ?? [];
}

export function matchesSubjectJenjang(subjectName: string, filter: SubjectJenjangFilter): boolean {
  if (filter === "ALL") return true;
  const jenjangList = getSubjectJenjangList(subjectName);
  return jenjangList.includes(filter);
}

const JENJANG_BADGE_LABELS: Record<SubjectJenjang, string> = {
  PAKET_A: "Paket A",
  PAKET_B: "Paket B",
  PAKET_C_IPA: "C-IPA",
  PAKET_C_IPS: "C-IPS",
};

export function getSubjectJenjangBadges(subjectName: string): string[] {
  return getSubjectJenjangList(subjectName).map((key) => JENJANG_BADGE_LABELS[key]);
}

const COMMA_CONTAINING_SUBJECTS = KESETARAAN_SUBJECT_CATALOG.map((item) => item.nama).filter((name) => name.includes(","));

export function parseTeacherSubjects(raw: string | null | undefined): string[] {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return [];
  if (/[;·|]/.test(trimmed)) {
    const parts = trimmed
      .split(/[;·|]/)
      .map((item) => item.trim())
      .filter(Boolean);
    return Array.from(new Set(parts));
  }
  // Pertahankan nama mapel tunggal yang memang mengandung koma (mis. PJOK)
  const exactCommaMatch = COMMA_CONTAINING_SUBJECTS.find((name) => name.toLowerCase() === trimmed.toLowerCase());
  if (exactCommaMatch) return [trimmed];
  return [trimmed];
}

export function formatTeacherSubjects(subjects: string[]): string {
  const cleaned = Array.from(new Set(subjects.map((item) => item.trim()).filter(Boolean)));
  return cleaned.join("; ");
}

type AcademicCacheShape = {
  mapel?: Array<{ id: string; nama: string; kkm?: number }>;
};

export function extractSubjectNames(payload: unknown): string[] {
  if (typeof payload !== "object" || payload === null || !("mapel" in payload)) return [];
  const raw = (payload as AcademicCacheShape).mapel;
  if (!Array.isArray(raw)) return [];
  const unique = new Set<string>();
  for (const item of raw) {
    if (typeof item === "object" && item !== null && "nama" in item && typeof item.nama === "string") {
      const cleaned = item.nama.trim();
      if (cleaned) unique.add(cleaned);
    }
  }
  return Array.from(unique).sort((a, b) => a.localeCompare(b, "id"));
}

/**
 * Mengambil daftar mata pelajaran sekolah dari `/api/sekolah/akademik` (dengan cache)
 * serta fallback otomatis ke daftar standar kesetaraan agar dropdown tidak pernah kosong.
 */
export function useSchoolSubjectOptions(endpoint: "/api/sekolah/akademik" | null = "/api/sekolah/akademik"): {
  subjects: string[];
  loading: boolean;
} {
  const [subjects, setSubjects] = useState<string[]>(() => {
    if (!endpoint) return FALLBACK_KESETARAAN_SUBJECTS;
    const cached = getCached<AcademicCacheShape>(endpoint);
    const names = extractSubjectNames(cached);
    return names.length > 0 ? names : FALLBACK_KESETARAAN_SUBJECTS;
  });
  const [loading, setLoading] = useState<boolean>(() => {
    if (!endpoint) return false;
    const cached = getCached<AcademicCacheShape>(endpoint);
    return extractSubjectNames(cached).length === 0;
  });

  useEffect(() => {
    if (!endpoint) return;
    const controller = new AbortController();
    fetchWithTimeout(endpoint, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) return;
        const payload: unknown = await response.json();
        setCached(endpoint, payload);
        const names = extractSubjectNames(payload);
        if (!controller.signal.aborted && names.length > 0) {
          setSubjects(names);
        }
      })
      .catch((failure: unknown) => {
        if (!isCallerAborted(failure, controller.signal)) {
          // Pertahankan daftar fallback standar bila gagal memuat
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [endpoint]);

  return { subjects, loading };
}
