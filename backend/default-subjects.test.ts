import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  DEFAULT_KESETARAAN_SUBJECTS,
  detectPermen12Phase,
  findMissingDefaultSubjects,
  getDefaultSubjectsForJenjang,
  normalizeSubjectKey,
  parseSubjectJenjangFilter,
  planSubjectDeduplication,
  resolvePermen12Skk,
} from "./default-subjects.js";

test("normalizeSubjectKey normalizes punctuation, casing, and extra whitespace", () => {
  assert.equal(normalizeSubjectKey("B. Inggris"), "b inggris");
  assert.equal(normalizeSubjectKey("  Pendidikan   Pancasila (PPKn) "), "pendidikan pancasila ppkn");
});

test("parseSubjectJenjangFilter accepts Paket A/B/C IPA/C IPS and defaults to ALL", () => {
  assert.equal(parseSubjectJenjangFilter("PAKET_A"), "PAKET_A");
  assert.equal(parseSubjectJenjangFilter("PAKET_B"), "PAKET_B");
  assert.equal(parseSubjectJenjangFilter("PAKET_C_IPA"), "PAKET_C_IPA");
  assert.equal(parseSubjectJenjangFilter("PAKET_C_IPS"), "PAKET_C_IPS");
  assert.equal(parseSubjectJenjangFilter("PAKET_C"), "PAKET_C");
  assert.equal(parseSubjectJenjangFilter("INVALID"), "ALL");
  assert.equal(parseSubjectJenjangFilter(undefined), "ALL");
});

test("findMissingDefaultSubjects skips existing subjects and legacy aliases without creating duplicates", () => {
  const existing = [
    "B. Inggris",
    "MTK",
    "PPKn",
    "Pendidikan Agama Islam (PAI)",
    "Teknologi Informasi dan Komunikasi (TIK)",
    "Prakarya & Kewirausahaan",
    "Bahasa Indonesia",
  ];
  const missing = findMissingDefaultSubjects(existing, "ALL");
  const missingNames = new Set(missing.map((item) => item.nama));

  assert.equal(missingNames.has("Bahasa Inggris"), false);
  assert.equal(missingNames.has("Matematika"), false);
  assert.equal(missingNames.has("Pendidikan Pancasila"), false);
  assert.equal(missingNames.has("Pendidikan Agama dan Budi Pekerti"), false);
  assert.equal(missingNames.has("Informatika"), false);
  assert.equal(missingNames.has("Keterampilan"), false);
  assert.equal(missingNames.has("Bahasa Indonesia"), false);

  assert.equal(missingNames.has("Ekonomi"), true);
  assert.equal(missingNames.has("Pemberdayaan"), true);
});

test("getDefaultSubjectsForJenjang separates Paket A, Paket B, Paket C IPA, and Paket C IPS accurately", () => {
  const paketA = new Set(getDefaultSubjectsForJenjang("PAKET_A").map((item) => item.nama));
  const paketB = new Set(getDefaultSubjectsForJenjang("PAKET_B").map((item) => item.nama));
  const paketCIpa = new Set(getDefaultSubjectsForJenjang("PAKET_C_IPA").map((item) => item.nama));
  const paketCIps = new Set(getDefaultSubjectsForJenjang("PAKET_C_IPS").map((item) => item.nama));

  assert.equal(paketA.has("Matematika"), true);
  assert.equal(paketA.has("Ilmu Pengetahuan Alam (IPA)"), true);
  assert.equal(paketA.has("Bahasa Inggris"), false);
  assert.equal(paketA.has("Ekonomi"), false);

  assert.equal(paketB.has("Bahasa Inggris"), true);
  assert.equal(paketB.has("Informatika"), true);
  assert.equal(paketB.has("Fisika"), false);
  assert.equal(paketB.has("Ekonomi"), false);

  assert.equal(paketCIpa.has("Fisika"), true);
  assert.equal(paketCIpa.has("Kimia"), true);
  assert.equal(paketCIpa.has("Biologi"), true);
  assert.equal(paketCIpa.has("Sejarah"), true);
  assert.equal(paketCIpa.has("Ekonomi"), false);
  assert.equal(paketCIpa.has("Sosiologi"), false);
  assert.equal(paketCIpa.has("Geografi"), false);

  assert.equal(paketCIps.has("Ekonomi"), true);
  assert.equal(paketCIps.has("Sosiologi"), true);
  assert.equal(paketCIps.has("Geografi"), true);
  assert.equal(paketCIps.has("Sejarah"), true);
  assert.equal(paketCIps.has("Fisika"), false);
  assert.equal(paketCIps.has("Kimia"), false);
  assert.equal(paketCIps.has("Biologi"), false);

  assert.ok(DEFAULT_KESETARAAN_SUBJECTS.every((item) => Number.isInteger(item.kkm) && item.kkm >= 0 && item.kkm <= 100));
});

test("resolvePermen12Skk returns phase-aware SKK per Permendikbudristek No. 12/2024 instead of flat 4", () => {
  assert.equal(detectPermen12Phase("Kelas 5 Paket A"), "paketA");
  assert.equal(detectPermen12Phase("Kelas 8 Paket B"), "paketB");
  assert.equal(detectPermen12Phase("Kelas 10 (IPS)"), "paketCFaseE");
  assert.equal(detectPermen12Phase("Kelas 12 IPS"), "paketCFaseF");

  assert.equal(resolvePermen12Skk("Bahasa Indonesia", "Kelas 12 IPS"), 3);
  assert.equal(resolvePermen12Skk("Matematika", "Kelas 10 (IPA)"), 3);
  assert.equal(resolvePermen12Skk("Pendidikan Agama dan Budi Pekerti", "Kelas 12 IPS"), 2);
  assert.equal(resolvePermen12Skk("PAI", "Kelas 12 IPS"), 2);
  assert.equal(resolvePermen12Skk("Seni dan Budaya", "Kelas 12 IPS"), 1);
  assert.equal(resolvePermen12Skk("Ekonomi", "Kelas 10 (IPS)"), 2);
  assert.equal(resolvePermen12Skk("Ekonomi", "Kelas 12 (IPS)"), 3);
  assert.equal(resolvePermen12Skk("Keterampilan", "Kelas 10 (IPS)"), 3);
  assert.equal(resolvePermen12Skk("Keterampilan", "Kelas 12 (IPS)"), 2);
  assert.equal(resolvePermen12Skk("Bahasa Sunda", "Kelas 12 (IPS)"), 2);
});

test("planSubjectDeduplication pairs B. Inggris/Bahasa Inggris and PAI/Pendidikan Agama dan Budi Pekerti", () => {
  const plans = planSubjectDeduplication([
    { id: "1", nama: "B. Inggris" },
    { id: "2", nama: "Bahasa Inggris" },
    { id: "3", nama: "Pendidikan Agama Islam (PAI)" },
    { id: "4", nama: "Pendidikan Agama dan Budi Pekerti" },
    { id: "5", nama: "Matematika" },
  ]);

  assert.equal(plans.length, 2);
  const inggris = plans.find((p) => p.canonicalName === "Bahasa Inggris");
  const agama = plans.find((p) => p.canonicalName === "Pendidikan Agama dan Budi Pekerti");

  assert.deepEqual(inggris?.keeper, { id: "2", nama: "Bahasa Inggris" });
  assert.deepEqual(inggris?.duplicates, [{ id: "1", nama: "B. Inggris" }]);
  assert.deepEqual(agama?.keeper, { id: "4", nama: "Pendidikan Agama dan Budi Pekerti" });
  assert.deepEqual(agama?.duplicates, [{ id: "3", nama: "Pendidikan Agama Islam (PAI)" }]);
});
