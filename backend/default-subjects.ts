export type SubjectJenjang = "PAKET_A" | "PAKET_B" | "PAKET_C_IPA" | "PAKET_C_IPS";
export type SubjectJenjangFilter = "ALL" | SubjectJenjang | "PAKET_C";
export type SubjectGroup = "UMUM" | "PEMINATAN" | "KHUSUS";

export type DefaultSubjectPreset = {
  nama: string;
  kkm: number;
  kelompok: SubjectGroup;
  jenjang: SubjectJenjang[];
  aliases: string[];
};

export const DEFAULT_KESETARAAN_SUBJECTS: DefaultSubjectPreset[] = [
  {
    nama: "Pendidikan Agama dan Budi Pekerti",
    kkm: 75,
    kelompok: "UMUM",
    jenjang: ["PAKET_A", "PAKET_B", "PAKET_C_IPA", "PAKET_C_IPS"],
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
    aliases: ["b indonesia", "bindo", "b indo", "bahasa indo"],
  },
  {
    nama: "Matematika",
    kkm: 70,
    kelompok: "UMUM",
    jenjang: ["PAKET_A", "PAKET_B", "PAKET_C_IPA", "PAKET_C_IPS"],
    aliases: ["mtk", "mat", "matematika umum"],
  },
  {
    nama: "Ilmu Pengetahuan Alam (IPA)",
    kkm: 72,
    kelompok: "UMUM",
    jenjang: ["PAKET_A", "PAKET_B"],
    aliases: ["ipa", "ilmu pengetahuan alam", "ipas", "ilmu pengetahuan alam dan sosial"],
  },
  {
    nama: "Ilmu Pengetahuan Sosial (IPS)",
    kkm: 72,
    kelompok: "UMUM",
    jenjang: ["PAKET_A", "PAKET_B"],
    aliases: ["ips", "ilmu pengetahuan sosial"],
  },
  {
    nama: "Bahasa Inggris",
    kkm: 72,
    kelompok: "UMUM",
    jenjang: ["PAKET_B", "PAKET_C_IPA", "PAKET_C_IPS"],
    aliases: ["b inggris", "bing", "b ing", "english"],
  },
  {
    nama: "Seni dan Budaya",
    kkm: 75,
    kelompok: "UMUM",
    jenjang: ["PAKET_A", "PAKET_B", "PAKET_C_IPA", "PAKET_C_IPS"],
    aliases: ["seni budaya", "sbdp", "seni rupa", "seni musik", "seni"],
  },
  {
    nama: "Pendidikan Jasmani, Olahraga, dan Kesehatan (PJOK)",
    kkm: 75,
    kelompok: "UMUM",
    jenjang: ["PAKET_A", "PAKET_B", "PAKET_C_IPA", "PAKET_C_IPS"],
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
    aliases: ["sejarah indonesia", "sejarah peminatan"],
  },
  {
    nama: "Fisika",
    kkm: 72,
    kelompok: "PEMINATAN",
    jenjang: ["PAKET_C_IPA"],
    aliases: ["fisika peminatan"],
  },
  {
    nama: "Kimia",
    kkm: 72,
    kelompok: "PEMINATAN",
    jenjang: ["PAKET_C_IPA"],
    aliases: ["kimia peminatan"],
  },
  {
    nama: "Biologi",
    kkm: 72,
    kelompok: "PEMINATAN",
    jenjang: ["PAKET_C_IPA"],
    aliases: ["biologi peminatan"],
  },
  {
    nama: "Ekonomi",
    kkm: 75,
    kelompok: "PEMINATAN",
    jenjang: ["PAKET_C_IPS"],
    aliases: ["ekonomi peminatan"],
  },
  {
    nama: "Sosiologi",
    kkm: 75,
    kelompok: "PEMINATAN",
    jenjang: ["PAKET_C_IPS"],
    aliases: ["sosiologi peminatan"],
  },
  {
    nama: "Geografi",
    kkm: 75,
    kelompok: "PEMINATAN",
    jenjang: ["PAKET_C_IPS"],
    aliases: ["geografi peminatan"],
  },
  {
    nama: "Informatika",
    kkm: 75,
    kelompok: "KHUSUS",
    jenjang: ["PAKET_B", "PAKET_C_IPA", "PAKET_C_IPS"],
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
    aliases: ["program pemberdayaan", "pemberdayaan masyarakat"],
  },
  {
    nama: "Keterampilan",
    kkm: 75,
    kelompok: "KHUSUS",
    jenjang: ["PAKET_A", "PAKET_B", "PAKET_C_IPA", "PAKET_C_IPS"],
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
