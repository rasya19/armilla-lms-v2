export type SubjectJenjang = "PAKET_A" | "PAKET_B" | "PAKET_C_IPA" | "PAKET_C_IPS";
export type SubjectJenjangFilter = "ALL" | SubjectJenjang | "PAKET_C";
export type SubjectGroup = "UMUM" | "PEMINATAN" | "KHUSUS";

export type Permen12SkkByPhase = {
  paketA: number;
  paketB: number;
  paketCFaseE: number;
  paketCFaseF: number;
};

export type DefaultSubjectPreset = {
  nama: string;
  kkm: number;
  kelompok: SubjectGroup;
  jenjang: SubjectJenjang[];
  skk: Permen12SkkByPhase;
  aliases: string[];
};

export const DEFAULT_KESETARAAN_SUBJECTS: DefaultSubjectPreset[] = [
  {
    nama: "Pendidikan Agama dan Budi Pekerti",
    kkm: 75,
    kelompok: "UMUM",
    jenjang: ["PAKET_A", "PAKET_B", "PAKET_C_IPA", "PAKET_C_IPS"],
    skk: { paketA: 2, paketB: 2, paketCFaseE: 2, paketCFaseF: 2 },
    aliases: [
      "pendidikan agama",
      "pendidikan agama islam",
      "pendidikan agama islam pai",
      "pai",
      "pabp",
      "agama",
    ],
  },
  {
    nama: "Pendidikan Pancasila",
    kkm: 75,
    kelompok: "UMUM",
    jenjang: ["PAKET_A", "PAKET_B", "PAKET_C_IPA", "PAKET_C_IPS"],
    skk: { paketA: 2, paketB: 2, paketCFaseE: 2, paketCFaseF: 2 },
    aliases: [
      "ppkn",
      "pkn",
      "pendidikan pancasila ppkn",
      "pendidikan pancasila dan kewarganegaraan",
      "pendidikan kewarganegaraan",
    ],
  },
  {
    nama: "Bahasa Indonesia",
    kkm: 75,
    kelompok: "UMUM",
    jenjang: ["PAKET_A", "PAKET_B", "PAKET_C_IPA", "PAKET_C_IPS"],
    skk: { paketA: 3, paketB: 3, paketCFaseE: 3, paketCFaseF: 3 },
    aliases: ["b indonesia", "bindo", "b indo", "bahasa indo"],
  },
  {
    nama: "Matematika",
    kkm: 70,
    kelompok: "UMUM",
    jenjang: ["PAKET_A", "PAKET_B", "PAKET_C_IPA", "PAKET_C_IPS"],
    skk: { paketA: 3, paketB: 3, paketCFaseE: 3, paketCFaseF: 3 },
    aliases: ["mtk", "mat", "matematika umum"],
  },
  {
    nama: "Ilmu Pengetahuan Alam (IPA)",
    kkm: 72,
    kelompok: "UMUM",
    jenjang: ["PAKET_A", "PAKET_B"],
    skk: { paketA: 2, paketB: 3, paketCFaseE: 2, paketCFaseF: 2 },
    aliases: ["ipa", "ilmu pengetahuan alam", "ipas", "ilmu pengetahuan alam dan sosial"],
  },
  {
    nama: "Ilmu Pengetahuan Sosial (IPS)",
    kkm: 72,
    kelompok: "UMUM",
    jenjang: ["PAKET_A", "PAKET_B"],
    skk: { paketA: 2, paketB: 2, paketCFaseE: 2, paketCFaseF: 2 },
    aliases: ["ips", "ilmu pengetahuan sosial"],
  },
  {
    nama: "Bahasa Inggris",
    kkm: 72,
    kelompok: "UMUM",
    jenjang: ["PAKET_B", "PAKET_C_IPA", "PAKET_C_IPS"],
    skk: { paketA: 1, paketB: 2, paketCFaseE: 2, paketCFaseF: 2 },
    aliases: ["b inggris", "bing", "b ing", "english"],
  },
  {
    nama: "Seni dan Budaya",
    kkm: 75,
    kelompok: "UMUM",
    jenjang: ["PAKET_A", "PAKET_B", "PAKET_C_IPA", "PAKET_C_IPS"],
    skk: { paketA: 2, paketB: 1, paketCFaseE: 1, paketCFaseF: 1 },
    aliases: ["seni budaya", "sbdp", "seni rupa", "seni musik", "seni"],
  },
  {
    nama: "Pendidikan Jasmani, Olahraga, dan Kesehatan (PJOK)",
    kkm: 75,
    kelompok: "UMUM",
    jenjang: ["PAKET_A", "PAKET_B", "PAKET_C_IPA", "PAKET_C_IPS"],
    skk: { paketA: 2, paketB: 2, paketCFaseE: 2, paketCFaseF: 2 },
    aliases: [
      "pjok",
      "penjaskes",
      "penjas",
      "olahraga",
      "pendidikan jasmani olahraga dan kesehatan",
    ],
  },
  {
    nama: "Sejarah",
    kkm: 75,
    kelompok: "UMUM",
    jenjang: ["PAKET_C_IPA", "PAKET_C_IPS"],
    skk: { paketA: 1, paketB: 2, paketCFaseE: 2, paketCFaseF: 2 },
    aliases: ["sejarah indonesia", "sejarah peminatan"],
  },
  {
    nama: "Fisika",
    kkm: 72,
    kelompok: "PEMINATAN",
    jenjang: ["PAKET_C_IPA"],
    skk: { paketA: 2, paketB: 2, paketCFaseE: 2, paketCFaseF: 3 },
    aliases: ["fisika peminatan"],
  },
  {
    nama: "Kimia",
    kkm: 72,
    kelompok: "PEMINATAN",
    jenjang: ["PAKET_C_IPA"],
    skk: { paketA: 2, paketB: 2, paketCFaseE: 2, paketCFaseF: 3 },
    aliases: ["kimia peminatan"],
  },
  {
    nama: "Biologi",
    kkm: 72,
    kelompok: "PEMINATAN",
    jenjang: ["PAKET_C_IPA"],
    skk: { paketA: 2, paketB: 2, paketCFaseE: 2, paketCFaseF: 3 },
    aliases: ["biologi peminatan"],
  },
  {
    nama: "Ekonomi",
    kkm: 75,
    kelompok: "PEMINATAN",
    jenjang: ["PAKET_C_IPS"],
    skk: { paketA: 2, paketB: 2, paketCFaseE: 2, paketCFaseF: 3 },
    aliases: ["ekonomi peminatan"],
  },
  {
    nama: "Sosiologi",
    kkm: 75,
    kelompok: "PEMINATAN",
    jenjang: ["PAKET_C_IPS"],
    skk: { paketA: 2, paketB: 2, paketCFaseE: 2, paketCFaseF: 3 },
    aliases: ["sosiologi peminatan"],
  },
  {
    nama: "Geografi",
    kkm: 75,
    kelompok: "PEMINATAN",
    jenjang: ["PAKET_C_IPS"],
    skk: { paketA: 2, paketB: 2, paketCFaseE: 2, paketCFaseF: 3 },
    aliases: ["geografi peminatan"],
  },
  {
    nama: "Informatika",
    kkm: 75,
    kelompok: "KHUSUS",
    jenjang: ["PAKET_B", "PAKET_C_IPA", "PAKET_C_IPS"],
    skk: { paketA: 1, paketB: 2, paketCFaseE: 2, paketCFaseF: 2 },
    aliases: [
      "tik",
      "informatika tik",
      "teknologi informasi dan komunikasi",
      "teknologi informasi dan komunikasi tik",
    ],
  },
  {
    nama: "Pemberdayaan",
    kkm: 75,
    kelompok: "KHUSUS",
    jenjang: ["PAKET_A", "PAKET_B", "PAKET_C_IPA", "PAKET_C_IPS"],
    skk: { paketA: 2, paketB: 2, paketCFaseE: 2, paketCFaseF: 2 },
    aliases: ["program pemberdayaan", "pemberdayaan masyarakat"],
  },
  {
    nama: "Keterampilan",
    kkm: 75,
    kelompok: "KHUSUS",
    jenjang: ["PAKET_A", "PAKET_B", "PAKET_C_IPA", "PAKET_C_IPS"],
    skk: { paketA: 2, paketB: 2, paketCFaseE: 3, paketCFaseF: 2 },
    aliases: [
      "prakarya",
      "prakarya dan kewirausahaan",
      "prakarya kewirausahaan",
      "keterampilan vokasi",
      "keterampilan fungsional",
    ],
  },
];

export function normalizeSubjectKey(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseSubjectJenjangFilter(value: unknown): SubjectJenjangFilter {
  if (
    value === "PAKET_A" ||
    value === "PAKET_B" ||
    value === "PAKET_C_IPA" ||
    value === "PAKET_C_IPS" ||
    value === "PAKET_C"
  ) {
    return value;
  }
  return "ALL";
}

export function getDefaultSubjectsForJenjang(jenjang: SubjectJenjangFilter = "ALL"): DefaultSubjectPreset[] {
  if (jenjang === "ALL") return DEFAULT_KESETARAAN_SUBJECTS;
  if (jenjang === "PAKET_C") {
    return DEFAULT_KESETARAAN_SUBJECTS.filter(
      (item) => item.jenjang.includes("PAKET_C_IPA") || item.jenjang.includes("PAKET_C_IPS"),
    );
  }
  return DEFAULT_KESETARAAN_SUBJECTS.filter((item) => item.jenjang.includes(jenjang));
}

export function findMissingDefaultSubjects(
  existingNames: string[],
  jenjang: SubjectJenjangFilter = "ALL",
): DefaultSubjectPreset[] {
  const existingKeys = new Set(existingNames.map((name) => normalizeSubjectKey(name)).filter(Boolean));
  return getDefaultSubjectsForJenjang(jenjang).filter((preset) => {
    const presetKeys = [normalizeSubjectKey(preset.nama), ...preset.aliases.map((alias) => normalizeSubjectKey(alias))];
    return !presetKeys.some((key) => existingKeys.has(key));
  });
}

const PRESET_BY_KEY = new Map<string, DefaultSubjectPreset>();
for (const preset of DEFAULT_KESETARAAN_SUBJECTS) {
  PRESET_BY_KEY.set(normalizeSubjectKey(preset.nama), preset);
  for (const alias of preset.aliases) {
    PRESET_BY_KEY.set(normalizeSubjectKey(alias), preset);
  }
}

export function detectPermen12Phase(kelasOrJenjang?: string | null): keyof Permen12SkkByPhase {
  const lower = (kelasOrJenjang ?? "").toLowerCase();
  const gradeMatch = lower.match(/\b(?:kelas|kls|tingkat)?\s*(1[0-2]|[1-9])\b/);
  if (gradeMatch) {
    const grade = Number(gradeMatch[1]);
    if (grade >= 1 && grade <= 6) return "paketA";
    if (grade >= 7 && grade <= 9) return "paketB";
    if (grade === 10) return "paketCFaseE";
    if (grade === 11 || grade === 12) return "paketCFaseF";
  }
  if (/\bpaket\s*a\b/.test(lower) || /\bfase\s*[abc]\b/.test(lower)) return "paketA";
  if (/\bpaket\s*b\b/.test(lower) || /\bfase\s*d\b/.test(lower)) return "paketB";
  if (/\bfase\s*e\b/.test(lower)) return "paketCFaseE";
  if (/\bfase\s*f\b/.test(lower) || /\bpaket\s*c\b/.test(lower)) return "paketCFaseF";
  return "paketCFaseF";
}

/**
 * Mengembalikan bobot SKK per semester mengacu pada Struktur Kurikulum Pendidikan Kesetaraan
 * Permendikbudristek No. 12 Tahun 2024 (bukan default 4 rata untuk seluruh mata pelajaran).
 * Untuk muatan lokal / mapel tambahan di luar katalog standar, fallback 2 SKK sesuai batas maks Mulok.
 */
export function resolvePermen12Skk(mapelNama: string, kelasOrJenjang?: string | null): number {
  const key = normalizeSubjectKey(mapelNama);
  const preset = PRESET_BY_KEY.get(key);
  if (!preset) return 2;
  const phase = detectPermen12Phase(kelasOrJenjang);
  return preset.skk[phase];
}

export function getCanonicalSubjectName(mapelNama: string): string {
  const key = normalizeSubjectKey(mapelNama);
  return PRESET_BY_KEY.get(key)?.nama ?? mapelNama.trim();
}

export type SubjectMergePlan = {
  canonicalName: string;
  keeper: { id: string; nama: string };
  duplicates: Array<{ id: string; nama: string }>;
};

export function planSubjectDeduplication<T extends { id: string; nama: string }>(
  subjects: T[],
): SubjectMergePlan[] {
  const groups = new Map<string, { canonicalName: string; items: T[] }>();
  for (const subject of subjects) {
    const canonicalName = getCanonicalSubjectName(subject.nama);
    const key = normalizeSubjectKey(canonicalName);
    if (!key) continue;
    const entry = groups.get(key);
    if (entry) {
      entry.items.push(subject);
    } else {
      groups.set(key, { canonicalName, items: [subject] });
    }
  }

  const plans: SubjectMergePlan[] = [];
  for (const { canonicalName, items } of groups.values()) {
    if (items.length < 2) continue;
    const canonicalKey = normalizeSubjectKey(canonicalName);
    const exactMatch = items.find((item) => normalizeSubjectKey(item.nama) === canonicalKey);
    const keeper = exactMatch ?? items[0];
    const duplicates = items.filter((item) => item.id !== keeper.id);
    if (duplicates.length > 0) {
      plans.push({
        canonicalName,
        keeper: { id: keeper.id, nama: keeper.nama },
        duplicates: duplicates.map((item) => ({ id: item.id, nama: item.nama })),
      });
    }
  }
  return plans;
}
