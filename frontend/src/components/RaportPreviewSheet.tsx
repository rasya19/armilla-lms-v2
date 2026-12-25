import { memo, useMemo } from "react";
import { createPortal } from "react-dom";
import { buildKopSuratProfile, KopSurat } from "./KopSurat";
import type { SchoolProfile } from "./schoolProfile";
import { parseRaportDate } from "../utils/raportDate";
import {
  buildEkskulDescription,
  buildP5DimensionNarrative,
  buildP5ProcessNote,
  buildRaportCompetencyNarrative,
  computeOverallP5Level,
  getP5DimensionMeta,
  getP5LevelLabel,
  type P5AchievementLevel,
  type RaportScoreSource,
} from "../utils/raportNarrative";

export type RaportWorkflowStatus = "DRAFT" | "SIAP_CETAK";
export type RaportWatermarkMode = "logo_lembaga" | "tut_wuri" | "none";
export type RaportPaperSize = "a4" | "f4";
export const TUT_WURI_WATERMARK_URL = "/icons/tut-wuri-handayani.svg";

export type RaportAttendanceCounts = {
  sakit: number;
  izin: number;
  alpa: number;
  hadir?: number;
};

export type RaportAttendanceOverride = {
  sakit: number | null;
  izin: number | null;
  alpa: number | null;
};

export type RaportPreviewMapelRow = {
  mapel: { id: string; nama: string; kkm: number; skk: number };
  nilaiMandiri: number | null;
  nilaiSimulasi: number | null;
  nilaiAkhir: number | null;
  catatan: string | null;
  sumberNilai: RaportScoreSource;
};

export type RaportPreviewExtra = {
  p5: {
    judulTemaUtama: string;
    catatanProses: string;
    items: Array<{
      id: string;
      dimensi: string;
      judulProjek: string;
      tingkatCapaian: P5AchievementLevel;
      deskripsi: string;
    }>;
  };
  ekstrakurikuler: Array<{
    id: string;
    kegiatan: string;
    predikat: string;
    keterangan: string;
  }>;
  prestasi: Array<{
    id: string;
    jenis: string;
    keterangan: string;
  }>;
};

export type RaportPreviewSheetProps = {
  sekolah: {
    nama: string;
    npsn: string | null;
    alamat: string | null;
    kabupatenKota: string | null;
    kepalaSekolah: string | null;
    logoUrl: string | null;
  };
  kopSurat?: SchoolProfile;
  waliKelasNama: string | null;
  kelasName: string;
  faseLabel: string;
  programDisplayLabel: string;
  tahunLabel: string;
  semesterLabel: string;
  tahunNama: string;
  siswa: {
    id: string;
    nama: string;
    nisn: string;
  };
  kelompokUmumScores: RaportPreviewMapelRow[];
  kelompokKeterampilanScores: RaportPreviewMapelRow[];
  allScores: RaportPreviewMapelRow[];
  totalSkk: number;
  isAllTransferSemester: boolean;
  hasTransferScoresInSemester: boolean;
  raportExtra: RaportPreviewExtra;
  titiMangsa?: string;
  watermarkMode?: RaportWatermarkMode;
  watermarkOpacity?: number;
  watermarkSize?: number;
  paperSize?: RaportPaperSize;
  showKopSurat?: boolean;
  showSkkColumn?: boolean;
  catatanWali: string;
  statusKenaikanLabel: string;
  attendance: {
    sakit: number;
    izin: number;
    alpa: number;
  };
  /** Optional class override for embedded screen preview vs print sheet */
  sheetClassName?: string;
  /** True when rendered inside the dedicated .print-only container */
  isPrintSheet?: boolean;
};

export const RaportPreviewSheet = memo(function RaportPreviewSheet({
  sekolah,
  kopSurat,
  waliKelasNama,
  kelasName,
  faseLabel,
  programDisplayLabel,
  tahunLabel,
  semesterLabel,
  tahunNama,
  siswa,
  kelompokUmumScores,
  kelompokKeterampilanScores,
  allScores,
  totalSkk,
  isAllTransferSemester,
  hasTransferScoresInSemester,
  raportExtra,
  titiMangsa,
  watermarkMode = "logo_lembaga",
  watermarkOpacity = 7,
  watermarkSize = 280,
  paperSize = "a4",
  showKopSurat = true,
  showSkkColumn = true,
  catatanWali,
  statusKenaikanLabel,
  attendance,
  sheetClassName,
  isPrintSheet = false,
}: RaportPreviewSheetProps) {
  const schoolName = kopSurat?.nama || sekolah.nama || "-";
  const schoolNpsn = kopSurat?.npsn || sekolah.npsn || "-";

  const p5ProcessText = useMemo(() => {
    const overallP5Level = computeOverallP5Level(raportExtra.p5.items.map((item) => item.tingkatCapaian));
    if (raportExtra.p5.items.length === 0 && !raportExtra.p5.catatanProses.trim()) {
      return "";
    }
    return buildP5ProcessNote({
      tingkatKeseluruhan: overallP5Level,
      judulProjek: raportExtra.p5.judulTemaUtama || raportExtra.p5.items[0]?.judulProjek,
      customNote: raportExtra.p5.catatanProses,
    });
  }, [raportExtra.p5]);

  const kopProfile = useMemo(() => buildKopSuratProfile(kopSurat, sekolah), [kopSurat, sekolah]);
  const watermarkSrc = useMemo(() => {
    if (watermarkMode === "none") return null;
    if (watermarkMode === "tut_wuri") return TUT_WURI_WATERMARK_URL;
    return kopProfile.logoUrl || sekolah.logoUrl || null;
  }, [watermarkMode, kopProfile.logoUrl, sekolah.logoUrl]);
  const umumRows = kelompokUmumScores.length > 0 ? kelompokUmumScores : allScores;
  const formattedToday = useMemo(
    () => new Date().toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" }),
    [],
  );
  const parsedTitiMangsa = titiMangsa ? parseRaportDate(titiMangsa) : null;
  const formattedTitiMangsa = parsedTitiMangsa
    ? parsedTitiMangsa.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
    : formattedToday;
  const portalHost = useMemo(() => {
    const rawWeb = kopProfile.websiteSekolah?.trim();
    if (rawWeb) {
      return rawWeb.replace(/^https?:\/\//i, "").replace(/\/+$/, "");
    }
    if (typeof window !== "undefined" && window.location?.host) {
      return window.location.host;
    }
    return "pkbm.siput.id";
  }, [kopProfile.websiteSekolah]);
  const footerRightLabel =
    schoolNpsn && schoolNpsn !== "-"
      ? `${schoolName} - NPSN ${schoolNpsn}`
      : schoolName;
  const dynamicPageFooterCss = useMemo(() => {
    const leftText = JSON.stringify(portalHost);
    const rightText = JSON.stringify(footerRightLabel);
    const pageSizeCss = paperSize === "f4" ? "215mm 330mm portrait" : "A4 portrait";
    return `@media print { @page { size: ${pageSizeCss}; margin: 8mm 8mm 14mm 8mm; @bottom-left { content: ${leftText}; font-family: ui-sans-serif, system-ui, -apple-system, sans-serif; font-size: 8pt; color: #64748B; vertical-align: middle; } @bottom-right { content: ${rightText}; font-family: ui-sans-serif, system-ui, -apple-system, sans-serif; font-size: 8pt; font-weight: 600; color: #64748B; vertical-align: middle; text-align: right; } } }`;
  }, [portalHost, footerRightLabel, paperSize]);

  const safeWmOpacity = Math.min(15, Math.max(5, Math.round(watermarkOpacity))) / 100;
  const safeWmSize = Math.min(420, Math.max(180, Math.round(watermarkSize)));

  const printWatermarkPortal =
    isPrintSheet && watermarkSrc && typeof document !== "undefined"
      ? createPortal(
          <div
            aria-hidden="true"
            data-paper-size={paperSize}
            className="raport-print-watermark-portal"
            style={
              {
                "--wm-opacity": String(safeWmOpacity),
                "--wm-size": `${safeWmSize}px`,
              } as React.CSSProperties
            }
          >
            <img src={watermarkSrc} alt="" loading="eager" decoding="sync" />
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      {printWatermarkPortal}
      <article
        data-paper-size={paperSize}
        data-no-kop={showKopSurat ? undefined : "true"}
        className={`raport-print-sheet relative overflow-hidden print:overflow-visible ${
          sheetClassName ??
          "print-sheet rounded-2xl border border-slate-300 bg-white p-6 text-slate-900 shadow-sm sm:p-8"
        }`}
      >
        {isPrintSheet && <style data-print-paper={paperSize}>{dynamicPageFooterCss}</style>}
        {watermarkSrc && !isPrintSheet && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-0 flex items-center justify-center select-none print:hidden"
          >
            <img
              src={watermarkSrc}
              alt=""
              loading="eager"
              decoding="sync"
              style={{
                width: `${safeWmSize}px`,
                maxWidth: "78%",
                opacity: safeWmOpacity,
              }}
              className="h-auto object-contain"
            />
          </div>
        )}
        <div className="relative z-10">
      {/* Kop Surat Resmi Lembaga (Konfigurasi di Profil & Identitas Sekolah) */}
      {showKopSurat && <KopSurat profile={kopProfile} />}

      <div className={`raport-title-block ${showKopSurat ? "mt-6" : "mt-0 pt-0"} space-y-1.5 text-center`}>
        <h3 className="text-sm font-black uppercase tracking-wide leading-snug text-slate-950 sm:text-base">
          {isAllTransferSemester
            ? "Rekap Konversi Nilai Leger Pindahan Pendidikan Kesetaraan"
            : "Laporan Hasil Belajar (Rapor) Pendidikan Kesetaraan"}
        </h3>
        {isAllTransferSemester && (
          <p className="mt-1 inline-block rounded-md border border-amber-400 bg-amber-50 px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wide text-amber-900">
            Salinan Konversi Nilai Sekolah Asal · Arsip Kelengkapan Transkrip
          </p>
        )}
        {!isAllTransferSemester && hasTransferScoresInSemester && (
          <p className="mt-1 text-[11px] font-semibold text-amber-800">
            * Memuat sebagian mata pelajaran hasil konversi nilai leger pindahan
          </p>
        )}
        <p className="mt-1 text-xs font-semibold text-slate-900">
          Kurikulum Merdeka · {programDisplayLabel} · Tahun Pelajaran {tahunLabel}
        </p>
      </div>

      {/* Identitas Pokok Rapor (Simetris & Presisi — Titik Dua Lurus Vertikal) */}
      <div className={`raport-identity-box print-avoid-break ${showKopSurat ? "mt-4" : "mt-2.5"} grid gap-x-8 gap-y-2 rounded-xl border border-slate-800 bg-neutral-50/70 px-4 py-3 text-xs text-slate-900 sm:grid-cols-2`}>
        <div className="space-y-1.5">
          <div className="grid grid-cols-[132px_12px_minmax(0,1fr)] items-baseline">
            <span className="text-slate-900">Nama Peserta Didik</span>
            <span className="text-center font-semibold text-slate-900">:</span>
            <span className="font-bold text-slate-950">{siswa.nama.trim()}</span>
          </div>
          <div className="grid grid-cols-[132px_12px_minmax(0,1fr)] items-baseline">
            <span className="text-slate-900">NISN / No. Induk</span>
            <span className="text-center font-semibold text-slate-900">:</span>
            <span className="font-mono font-bold text-slate-950">{(siswa.nisn || "-").trim()}</span>
          </div>
          <div className="grid grid-cols-[132px_12px_minmax(0,1fr)] items-baseline">
            <span className="text-slate-900">Satuan Pendidikan</span>
            <span className="text-center font-semibold text-slate-900">:</span>
            <span className="font-semibold text-slate-900">{schoolName.trim()}</span>
          </div>
        </div>
        <div className="space-y-1.5">
          <div className="grid grid-cols-[108px_12px_minmax(0,1fr)] items-baseline">
            <span className="text-slate-900">Kelas / Fase</span>
            <span className="text-center font-semibold text-slate-900">:</span>
            <span className="font-bold text-slate-950">{`${kelasName} / ${faseLabel}`.trim()}</span>
          </div>
          <div className="grid grid-cols-[108px_12px_minmax(0,1fr)] items-baseline">
            <span className="text-slate-900">Semester / TA</span>
            <span className="text-center font-semibold text-slate-900">:</span>
            <span className="font-semibold text-slate-900">
              {semesterLabel && tahunNama ? `${semesterLabel} / ${tahunNama}` : "-"}
            </span>
          </div>
          <div className="grid grid-cols-[108px_12px_minmax(0,1fr)] items-baseline">
            <span className="text-slate-900">NPSN</span>
            <span className="text-center font-semibold text-slate-900">:</span>
            <span className="font-mono font-semibold text-slate-900">{schoolNpsn.trim()}</span>
          </div>
        </div>
      </div>

      {/* Tabel Capaian Intrakurikuler Kurikulum Merdeka Kesetaraan */}
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[620px] table-fixed border-collapse border border-slate-800 text-left text-xs">
          <colgroup>
            <col className="w-[5%]" />
            <col className={showSkkColumn ? "w-[23%]" : "w-[25%]"} />
            {showSkkColumn && <col className="w-[8%]" />}
            <col className={showSkkColumn ? "w-[9%]" : "w-[10%]"} />
            <col className={showSkkColumn ? "w-[55%]" : "w-[60%]"} />
          </colgroup>
          <thead>
            <tr className="bg-neutral-100 font-extrabold text-slate-950">
              <th className="border border-slate-800 px-1.5 py-2 text-center">No</th>
              <th className="border border-slate-800 px-2.5 py-2">Mata Pelajaran</th>
              {showSkkColumn && <th className="border border-slate-800 px-1.5 py-2 text-center leading-tight">Bobot SKK</th>}
              <th className="border border-slate-800 px-1.5 py-2 text-center leading-tight">Nilai Akhir</th>
              <th className="border border-slate-800 px-3 py-2">Capaian Kompetensi</th>
            </tr>
          </thead>
          <tbody>
            <tr className="raport-section-row bg-neutral-50 font-bold text-slate-950">
              <td colSpan={showSkkColumn ? 5 : 4} className="border border-slate-800 px-3 py-1.5 text-[11px] uppercase tracking-wide">
                A. Kelompok Mata Pelajaran Umum
              </td>
            </tr>
            {umumRows.map((row, index) => (
              <tr key={row.mapel.id}>
                <td className="border border-slate-800 px-1.5 py-2 text-center align-top tabular-nums">{index + 1}</td>
                <td className="break-words border border-slate-800 px-2.5 py-2 align-top font-semibold leading-snug text-slate-900">
                  {row.mapel.nama}
                </td>
                {showSkkColumn && (
                  <td className="border border-slate-800 px-1.5 py-2 text-center align-top tabular-nums">{row.mapel.skk}</td>
                )}
                <td className="border border-slate-800 px-1.5 py-2 text-center align-top text-sm font-extrabold tabular-nums text-slate-950">
                  {row.nilaiAkhir !== null ? row.nilaiAkhir : "-"}
                </td>
                <td className="break-words border border-slate-800 px-3 py-1.5 align-top leading-[1.3] text-slate-900">
                  {buildRaportCompetencyNarrative({
                    mapelNama: row.mapel.nama,
                    nilaiAkhir: row.nilaiAkhir,
                    customNote: row.catatan,
                    source: row.sumberNilai,
                  })}
                </td>
              </tr>
            ))}

            {kelompokKeterampilanScores.length > 0 && (
              <>
                <tr className="raport-section-row bg-neutral-50 font-bold text-slate-950">
                  <td colSpan={showSkkColumn ? 5 : 4} className="border border-slate-800 px-3 py-1.5 text-[11px] uppercase tracking-wide">
                    B. Kelompok Pemberdayaan dan Keterampilan (Integrasi P5)
                  </td>
                </tr>
                {kelompokKeterampilanScores.map((row, index) => (
                  <tr key={row.mapel.id}>
                    <td className="border border-slate-800 px-1.5 py-2 text-center align-top tabular-nums">{index + 1}</td>
                    <td className="break-words border border-slate-800 px-2.5 py-2 align-top font-semibold leading-snug text-slate-900">
                      {row.mapel.nama}
                    </td>
                    {showSkkColumn && (
                      <td className="border border-slate-800 px-1.5 py-2 text-center align-top tabular-nums">{row.mapel.skk}</td>
                    )}
                    <td className="border border-slate-800 px-1.5 py-2 text-center align-top text-sm font-extrabold tabular-nums text-slate-950">
                      {row.nilaiAkhir !== null ? row.nilaiAkhir : "-"}
                    </td>
                    <td className="break-words border border-slate-800 px-3 py-1.5 align-top leading-[1.3] text-slate-900">
                      {buildRaportCompetencyNarrative({
                        mapelNama: row.mapel.nama,
                        nilaiAkhir: row.nilaiAkhir,
                        customNote: row.catatan,
                        source: row.sumberNilai,
                      })}
                    </td>
                  </tr>
                ))}
              </>
            )}
            {showSkkColumn && (
              <tr className="bg-neutral-100 font-extrabold text-slate-950">
                <td colSpan={2} className="border border-slate-800 px-3 py-2 text-right">
                  Total Bobot SKK Semester Ini
                </td>
                <td className="border border-slate-800 px-2 py-2 text-center tabular-nums">{totalSkk} SKK</td>
                <td colSpan={2} className="border border-slate-800 px-3 py-2 text-[11px] font-medium text-slate-900">
                  1 SKK setara 1 JP Tatap Muka / 2 JP Tutorial / 3 JP Mandiri (Permendikbudristek No. 12 Tahun 2024). Deskripsi capaian kompetensi mengacu pada Permendikbudristek No. 21 Tahun 2022 &amp; Panduan Pembelajaran dan Asesmen Kemendikbudristek.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* C. Capaian Projek / Karakter (P5 / Pemberdayaan & Keterampilan) */}
      <div className="raport-section-block print-avoid-break mt-4 space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h4 className="text-xs font-extrabold uppercase tracking-wide text-slate-900">
            C. Capaian Projek / Karakter (P5 / Pemberdayaan &amp; Keterampilan)
          </h4>
          {raportExtra.p5.judulTemaUtama.trim() && (
            <span className="text-[11px] font-semibold text-slate-900">
              Tema / Judul Projek: <strong className="text-slate-950">{raportExtra.p5.judulTemaUtama.trim()}</strong>
            </span>
          )}
        </div>
        <table className="w-full border-collapse border border-slate-800 text-left text-xs">
          <thead>
            <tr className="bg-neutral-100 font-extrabold text-slate-950">
              <th className="w-10 border border-slate-800 px-2 py-1.5 text-center">No</th>
              <th className="w-56 border border-slate-800 px-3 py-1.5">Dimensi / Elemen &amp; Projek</th>
              <th className="w-36 border border-slate-800 px-2.5 py-1.5 text-center">Tingkat Capaian</th>
              <th className="border border-slate-800 px-3 py-1.5">Deskripsi Capaian</th>
            </tr>
          </thead>
          <tbody>
            {raportExtra.p5.items.length === 0 ? (
              <tr>
                <td colSpan={4} className="border border-slate-800 px-3 py-2 text-center italic text-slate-500">
                  Belum ada catatan capaian projek P5 / pemberdayaan &amp; keterampilan pada semester berjalan.
                </td>
              </tr>
            ) : (
              raportExtra.p5.items.map((item, idx) => {
                const dimMeta = getP5DimensionMeta(item.dimensi);
                const projekTitle = item.judulProjek.trim() || raportExtra.p5.judulTemaUtama.trim();
                const narrative = buildP5DimensionNarrative({
                  dimensi: item.dimensi,
                  judulProjek: projekTitle,
                  tingkatCapaian: item.tingkatCapaian,
                  customNote: item.deskripsi,
                });
                return (
                  <tr key={item.id}>
                    <td className="border border-slate-800 px-2 py-1.5 text-center align-top tabular-nums">{idx + 1}</td>
                    <td className="border border-slate-800 px-3 py-1.5 align-top">
                      <p className="font-semibold text-slate-900">{dimMeta.label}</p>
                      {projekTitle && <p className="mt-0.5 text-[11px] text-slate-900">Projek: {projekTitle}</p>}
                    </td>
                    <td className="border border-slate-800 px-2 py-1.5 text-center align-top font-bold text-slate-900">
                      {getP5LevelLabel(item.tingkatCapaian)}
                    </td>
                    <td className="border border-slate-800 px-3 py-1.5 align-top leading-[1.3] text-slate-900">
                      {narrative}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
        {p5ProcessText && (
          <div className="rounded-lg border border-slate-800 bg-slate-50/70 px-3 py-2 text-xs">
            <span className="font-extrabold text-slate-900">Catatan Proses Projek: </span>
            <span className="leading-[1.3] text-slate-900">{p5ProcessText}</span>
          </div>
        )}
      </div>

      {/* D. Kegiatan Ekstrakurikuler / Pengembangan Diri (Full-Width) */}
      <div className="print-avoid-break mt-4">
        <h4 className="mb-1.5 text-xs font-extrabold uppercase tracking-wide text-slate-900">
          D. Ekstrakurikuler / Pengembangan Diri
        </h4>
        <table className="w-full border-collapse border border-slate-800 text-left text-xs">
          <thead>
            <tr className="bg-neutral-100 font-extrabold text-slate-950">
              <th className="w-10 border border-slate-800 px-2.5 py-1.5 text-center">No</th>
              <th className="w-52 border border-slate-800 px-3 py-1.5">Kegiatan</th>
              <th className="w-28 border border-slate-800 px-2.5 py-1.5 text-center">Predikat</th>
              <th className="border border-slate-800 px-3 py-1.5">Keterangan</th>
            </tr>
          </thead>
          <tbody>
            {raportExtra.ekstrakurikuler.length === 0 ? (
              <tr>
                <td colSpan={4} className="border border-slate-800 px-3 py-2 text-center italic text-slate-500">
                  Belum ada kegiatan ekstrakurikuler pada semester berjalan.
                </td>
              </tr>
            ) : (
              raportExtra.ekstrakurikuler.map((item, idx) => (
                <tr key={item.id}>
                  <td className="border border-slate-800 px-2.5 py-1.5 text-center align-top tabular-nums">{idx + 1}</td>
                  <td className="border border-slate-800 px-3 py-1.5 align-top font-semibold text-slate-900">
                    {item.kegiatan || "-"}
                  </td>
                  <td className="border border-slate-800 px-2.5 py-1.5 text-center align-top font-bold text-slate-900">
                    {item.predikat || "Baik"}
                  </td>
                  <td className="border border-slate-800 px-3 py-1.5 align-top leading-[1.3] text-slate-900">
                    {buildEkskulDescription({
                      kegiatan: item.kegiatan,
                      predikat: item.predikat,
                      customNote: item.keterangan,
                    })}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* E. Prestasi (Full-Width, di bawah Ekstrakurikuler) */}
      <div className="raport-section-block print-avoid-break mt-4">
        <h4 className="mb-1.5 text-xs font-extrabold uppercase tracking-wide text-slate-900">E. Prestasi</h4>
        <table className="w-full border-collapse border border-slate-800 text-left text-xs">
          <thead>
            <tr className="bg-neutral-100 font-extrabold text-slate-950">
              <th className="w-10 border border-slate-800 px-2.5 py-1.5 text-center">No</th>
              <th className="w-60 border border-slate-800 px-3 py-1.5">Jenis Prestasi</th>
              <th className="border border-slate-800 px-3 py-1.5">Keterangan</th>
            </tr>
          </thead>
          <tbody>
            {raportExtra.prestasi.length === 0 ? (
              <tr>
                <td colSpan={3} className="border border-slate-800 px-3 py-2 text-center italic text-slate-500">
                  Belum ada catatan prestasi pada semester berjalan.
                </td>
              </tr>
            ) : (
              raportExtra.prestasi.map((item, idx) => (
                <tr key={item.id}>
                  <td className="border border-slate-800 px-2.5 py-1.5 text-center align-top tabular-nums">{idx + 1}</td>
                  <td className="border border-slate-800 px-3 py-1.5 align-top font-semibold text-slate-900">
                    {item.jenis || "-"}
                  </td>
                  <td className="border border-slate-800 px-3 py-1.5 align-top leading-[1.3] text-slate-900">
                    {item.keterangan || "-"}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Grup Penutup: Catatan Wali, Ketidakhadiran & Blok Pengesahan TTD (dijaga bersama agar TTD tidak yatim di halaman sendiri) */}
      <div className="raport-closing-group print-avoid-break">
        {/* Catatan Wali Kelas, Ketidakhadiran & Keputusan */}
        <div className="raport-section-block print-avoid-break mt-4 grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-800 p-3 text-xs sm:col-span-2">
            <p className="font-extrabold text-slate-900">Catatan Wali Kelas / Tutor Pembimbing</p>
            <p className="mt-1 leading-[1.3] text-slate-900">{catatanWali}</p>
            <p className="mt-3 border-t border-slate-200 pt-2 text-xs">
              <span className="font-bold text-slate-900">Keputusan Semester:</span>{" "}
              <strong className="text-slate-950">{statusKenaikanLabel}</strong>
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 p-3 text-xs">
            <p className="font-extrabold text-slate-900">Ketidakhadiran</p>
            <table className="mt-2 w-full text-xs">
              <tbody>
                <tr className="border-b border-slate-200">
                  <td className="py-1 text-slate-900">Sakit</td>
                  <td className="py-1 text-right font-semibold tabular-nums">: {attendance.sakit} hari</td>
                </tr>
                <tr className="border-b border-slate-200">
                  <td className="py-1 text-slate-900">Izin</td>
                  <td className="py-1 text-right font-semibold tabular-nums">: {attendance.izin} hari</td>
                </tr>
                <tr>
                  <td className="py-1 text-slate-900">Tanpa Keterangan</td>
                  <td className="py-1 text-right font-semibold tabular-nums">: {attendance.alpa} hari</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Blok Pengesahan Tanda Tangan Siap Cetak */}
        <div className="raport-signature-block print-avoid-break mt-8 grid grid-cols-3 items-end gap-4 text-center text-xs">
          <div>
            <p className="text-slate-900">Mengetahui,</p>
            <p className="font-bold text-slate-900">Orang Tua / Wali</p>
            <div className="h-16 print:h-12" />
            <p className="mx-auto w-40 border-b border-slate-800 pb-0.5 font-semibold text-slate-900">&nbsp;</p>
          </div>
          <div className="flex flex-col items-center justify-end">
            <p className="text-slate-900">Mengetahui,</p>
            <p className="font-bold text-slate-900">Kepala {schoolName}</p>
            <div className="h-16 print:h-12" />
            <p className="font-bold underline">{sekolah.kepalaSekolah || "Kepala PKBM"}</p>
          </div>
          <div>
            <p className="text-slate-900">
              {(sekolah.kabupatenKota || "Setempat")
                .replace(/^(?:Kabupaten|Kab\.?|Kota\s+(?:Adm\.?|Administrasi)|Kota)\s+/i, "")
                .trim() || "Setempat"}
              , {formattedTitiMangsa}
            </p>
            <p className="font-bold text-slate-900">Wali Kelas / Tutor</p>
            <div className="h-16 print:h-12" />
            <p className="font-bold underline">{waliKelasNama || "Wali Kelas"}</p>
          </div>
        </div>
      </div>
      </div>

      {/* Footer Pratinjau Layar (saat cetak memakai @page @bottom-left & @bottom-right di tepi bawah setiap halaman) */}
      <footer className="raport-print-footer relative z-10 mt-6 flex items-center justify-between gap-4 border-t border-slate-300 pt-2 text-[10px] text-slate-500">
        <span className="truncate font-medium">{portalHost}</span>
        <span className="truncate text-right font-semibold text-slate-900">{footerRightLabel}</span>
      </footer>
      </article>
    </>
  );
});
