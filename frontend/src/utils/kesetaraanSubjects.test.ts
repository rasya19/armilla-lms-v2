import { strict as assert } from "node:assert";
import { test } from "node:test";
import { filterItemsByKesetaraanTrack } from "./kesetaraanSubjects";

test("Paket C IPS hides IPS terpadu and IPA subjects, while Paket C IPA hides IPA terpadu and IPS subjects", () => {
  const mapels = [
    { id: "1", nama: "Pendidikan Agama dan Budi Pekerti" },
    { id: "2", nama: "Ilmu Pengetahuan Alam (IPA)" },
    { id: "3", nama: "Ilmu Pengetahuan Sosial (IPS)" },
    { id: "4", nama: "Fisika" },
    { id: "5", nama: "Kimia" },
    { id: "6", nama: "Biologi" },
    { id: "7", nama: "Geografi" },
    { id: "8", nama: "Ekonomi" },
    { id: "9", nama: "Sosiologi" },
    { id: "10", nama: "Sejarah" },
  ];

  const ipsFiltered = filterItemsByKesetaraanTrack(mapels, (m) => m.nama, "Kelas 12 IPS", "IPS").map((m) => m.nama);
  assert.equal(ipsFiltered.includes("Ilmu Pengetahuan Sosial (IPS)"), false);
  assert.equal(ipsFiltered.includes("Ilmu Pengetahuan Alam (IPA)"), false);
  assert.equal(ipsFiltered.includes("Fisika"), false);
  assert.equal(ipsFiltered.includes("Kimia"), false);
  assert.equal(ipsFiltered.includes("Geografi"), true);
  assert.equal(ipsFiltered.includes("Ekonomi"), true);
  assert.equal(ipsFiltered.includes("Sosiologi"), true);
  assert.equal(ipsFiltered.includes("Sejarah"), true);

  const ipaFiltered = filterItemsByKesetaraanTrack(mapels, (m) => m.nama, "Kelas 12 IPA", "IPA").map((m) => m.nama);
  assert.equal(ipaFiltered.includes("Ilmu Pengetahuan Alam (IPA)"), false);
  assert.equal(ipaFiltered.includes("Ilmu Pengetahuan Sosial (IPS)"), false);
  assert.equal(ipaFiltered.includes("Geografi"), false);
  assert.equal(ipaFiltered.includes("Ekonomi"), false);
  assert.equal(ipaFiltered.includes("Fisika"), true);
  assert.equal(ipaFiltered.includes("Kimia"), true);
  assert.equal(ipaFiltered.includes("Biologi"), true);
  assert.equal(ipaFiltered.includes("Sejarah"), true);
});

test("filterItemsByKesetaraanTrack deduplicates alias subjects and prefers scored entries", () => {
  const rows = [
    { id: "a1", nama: "Pendidikan Agama Islam (PAI)", score: 0 },
    { id: "a2", nama: "Pendidikan Agama dan Budi Pekerti", score: 0 },
    { id: "b1", nama: "B. Inggris", score: 84.4 },
    { id: "b2", nama: "Bahasa Inggris", score: 0 },
    { id: "c1", nama: "Teknologi Informasi dan Komunikasi (TIK)", score: 0 },
    { id: "c2", nama: "Informatika", score: 0 },
  ];

  const cleaned = filterItemsByKesetaraanTrack(rows, (r) => r.nama, "Kelas 12 IPS", "IPS", "Paket C", {
    scoreItem: (r) => r.score,
  });

  assert.deepEqual(
    cleaned.map((r) => ({ id: r.id, nama: r.nama })),
    [
      { id: "a2", nama: "Pendidikan Agama dan Budi Pekerti" },
      { id: "b1", nama: "B. Inggris" },
      { id: "c2", nama: "Informatika" },
    ],
  );
});
