import { strict as assert } from "node:assert";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { RaportPreviewSheet, type RaportPreviewSheetProps } from "./RaportPreviewSheet";

test("preview and print show an optional titi mangsa without replacing today's date", () => {
  const props: RaportPreviewSheetProps = {
    sekolah: { nama: "PKBM", npsn: null, alamat: null, kabupatenKota: "Bandung", kepalaSekolah: null, logoUrl: null },
    waliKelasNama: null, kelasName: "Paket C", faseLabel: "Fase F", programDisplayLabel: "Paket C",
    tahunLabel: "2026/2027", semesterLabel: "Ganjil", tahunNama: "2026/2027",
    siswa: { id: "student-1", nama: "Siswa", nisn: "123" },
    kelompokUmumScores: [], kelompokKeterampilanScores: [], allScores: [], totalSkk: 0,
    isAllTransferSemester: false, hasTransferScoresInSemester: false,
    raportExtra: { p5: { judulTemaUtama: "", catatanProses: "", items: [] }, ekstrakurikuler: [], prestasi: [] },
    catatanWali: "", statusKenaikanLabel: "", attendance: { sakit: 0, izin: 0, alpa: 0 },
  };
  const today = new Date().toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
  const render = (titiMangsa?: string, preview = false) => renderToStaticMarkup(createElement(RaportPreviewSheet, {
    ...props, titiMangsa, ...(preview ? { sheetClassName: "preview" } : {}),
  }));
  for (const preview of [false, true]) {
    const filled = render("2026-12-15", preview);
    assert.match(filled, /Titi Mangsa Rapor: 15 Desember 2026/);
    assert.ok(filled.includes(`Bandung, ${today}`));
    for (const emptyOrInvalid of [undefined, "", "2026-02-29"]) {
      const blank = render(emptyOrInvalid, preview);
      assert.ok(blank.includes(`Titi Mangsa Rapor: ${today}`));
      assert.ok(blank.includes(`Bandung, ${today}`));
    }
  }
});
