import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  BookMarked,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  Printer,
  RefreshCw,
  Search,
  UserCheck,
  Users,
} from "lucide-react";
import { CardGridSkeleton, DashboardHero, EmptyState } from "./DashboardUI";
import { buildKopSuratProfile, KopSurat } from "./KopSurat";
import type { SchoolProfile } from "./schoolProfile";
import { useTenantTheme } from "./TenantThemeProvider";
import { describeFetchError, fetchWithTimeout, isCallerAborted } from "./fetchWithTimeout";

type BukuIndukSchoolInfo = {
  nama: string;
  npsn: string | null;
  alamat: string | null;
  kabupatenKota: string | null;
  kepalaSekolah: string | null;
  logoUrl: string | null;
};

type BukuIndukListItem = {
  noRegister: number;
  id: string;
  nisn: string;
  nik: string | null;
  nama: string;
  jenisKelamin: string | null;
  tempatLahir: string | null;
  tanggalLahir: string | null;
  jenjang: string | null;
  kelasId: string | null;
  kelasNama: string;
  status: string;
  tanggalMasuk: string | null;
  sekolahAsal: string | null;
  namaAyah: string | null;
  namaIbu: string | null;
  telepon: string | null;
  alamatRingkas: string | null;
  urlFotoIjazah: string | null;
  transkripDiterbitkan: boolean;
  transkripDiterbitkanPada: string | null;
  semesterNilaiCount: number;
};

type BukuIndukListPayload = {
  sekolah: BukuIndukSchoolInfo;
  kopSurat: Partial<SchoolProfile> | null;
  kelasList: Array<{ id: string; nama: string }>;
  summary: {
    total: number;
    aktif: number;
    alumni: number;
    lainnya: number;
  };
  items: BukuIndukListItem[];
};

type BukuIndukSemesterScore = {
  mapelId: string;
  mapelNama: string;
  kkm: number;
  nilaiMandiri: number;
  nilaiSimulasi: number;
  nilaiAkhir: number;
  catatanKompetensi: string | null;
};

type BukuIndukSemesterRecord = {
  tahunAjaranId: string;
  tahunNama: string;
  semester: string;
  statusKenaikan: string | null;
  catatanWali: string | null;
  raportDiterbitkan: boolean;
  kehadiran: {
    hadir: number;
    sakit: number;
    izin: number;
    alpa: number;
  };
  rataRata: number | null;
  nilai: BukuIndukSemesterScore[];
};

type BukuIndukDetailPayload = {
  sekolah: BukuIndukSchoolInfo;
  kopSurat: Partial<SchoolProfile> | null;
  kelasNama: string;
  siswa: {
    id: string;
    nisn: string;
    nik: string | null;
    noKk: string | null;
    nama: string;
    kelasId: string | null;
    email: string | null;
    telepon: string | null;
    status: string;
    tempatLahir: string | null;
    tanggalLahir: string | null;
    jenisKelamin: string | null;
    jenjang: string | null;
    tanggalMasuk: string | null;
    jalurPendaftaran: string | null;
    namaAyah: string | null;
    teleponAyah: string | null;
    pekerjaanAyah: string | null;
    namaIbu: string | null;
    namaIbuKandung: string | null;
    teleponIbu: string | null;
    pekerjaanIbu: string | null;
    namaWali: string | null;
    teleponWali: string | null;
    pekerjaanWali: string | null;
    alamatLengkap: string | null;
    desaKelurahan: string | null;
    kecamatan: string | null;
    sekolahAsal: string | null;
    npsnAsal: string | null;
    nomorIjazahTerakhir: string | null;
    urlFotoIjazah: string | null;
    transkripDiterbitkan: boolean;
    transkripDiterbitkanPada: string | null;
  };
  biodata: {
    namaPanggilan?: string;
    anakKe?: string;
    tempatLahir?: string;
    tanggalLahir?: string;
    jenisKelamin?: string;
    alamat?: string;
    namaOrangTuaWali?: string;
    pekerjaanOrangTuaWali?: string;
    asalLembaga?: string;
    tanggalMasuk?: string;
    semesterMasuk?: string;
    keteranganPindah?: string;
    isSiswaPindahan?: boolean;
    pasFotoUrl?: string;
  };
  semesters: BukuIndukSemesterRecord[];
};

function formatDateId(iso: string | null | undefined): string {
  if (!iso) return "-";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(parsed);
}

function formatGender(raw: string | null | undefined): string {
  const val = (raw ?? "").trim().toUpperCase();
  if (val === "L" || val === "LAKI-LAKI" || val === "LAKI LAKI") return "Laki-laki";
  if (val === "P" || val === "PEREMPUAN") return "Perempuan";
  return raw?.trim() || "-";
}

function formatStatusKenaikan(raw: string | null | undefined): string {
  const val = (raw ?? "").trim().toUpperCase();
  if (val === "NAIK_KELAS") return "Naik Kelas / Tingkatan";
  if (val === "LULUS") return "Lulus";
  if (val === "TINGGAL_KELAS") return "Belum Naik Kelas";
  if (val === "PROSES") return "Dalam Proses";
  return raw?.trim() || "-";
}

function statusBadgeClass(status: string): string {
  const lower = status.trim().toLowerCase();
  if (lower === "aktif") return "border-emerald-200 bg-emerald-50 text-emerald-800";
  if (lower === "alumni" || lower === "lulus") return "border-sky-200 bg-sky-50 text-sky-800";
  return "border-amber-200 bg-amber-50 text-amber-800";
}

function normalizeJenjangGroup(jenjang: string | null | undefined, kelasNama: string | null | undefined): string {
  const combined = `${jenjang ?? ""} ${kelasNama ?? ""}`.toLowerCase();
  if (combined.includes("paket a") || /\b(?:kelas|kls)\s*[1-6]\b/.test(combined)) return "Paket A";
  if (combined.includes("paket b") || /\b(?:kelas|kls)\s*[7-9]\b/.test(combined)) return "Paket B";
  if (combined.includes("paket c") || /\b(?:kelas|kls)\s*(?:10|11|12)\b/.test(combined)) return "Paket C";
  return jenjang?.trim() || "Lainnya";
}

export function SchoolBukuIndukView() {
  const isDark = useTenantTheme() === "dark";
  const [data, setData] = useState<BukuIndukListPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [search, setSearch] = useState("");
  const [kelasFilter, setKelasFilter] = useState("semua");
  const [statusFilter, setStatusFilter] = useState<"semua" | "aktif" | "alumni" | "lainnya">("semua");
  const [jenjangFilter, setJenjangFilter] = useState("semua");

  const [selectedSiswaId, setSelectedSiswaId] = useState<string | null>(null);
  const [detail, setDetail] = useState<BukuIndukDetailPayload | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");

  const loadList = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError("");
    try {
      const res = await fetchWithTimeout("/api/sekolah/buku-induk", {
        cache: "no-store",
        signal,
      });
      const body = (await res.json().catch(() => null)) as (BukuIndukListPayload & { error?: string }) | null;
      if (!res.ok || !body) {
        throw new Error(body?.error || "Gagal memuat data Buku Induk.");
      }
      setData(body);
    } catch (failure) {
      if (isCallerAborted(failure, signal)) return;
      setError(describeFetchError(failure, "Data Buku Induk belum dapat dimuat."));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadList(controller.signal);
    return () => controller.abort();
  }, [loadList]);

  const loadDetail = useCallback(async (siswaId: string) => {
    setSelectedSiswaId(siswaId);
    setDetailLoading(true);
    setDetailError("");
    try {
      const res = await fetchWithTimeout(`/api/sekolah/buku-induk/${encodeURIComponent(siswaId)}`, {
        cache: "no-store",
      });
      const body = (await res.json().catch(() => null)) as (BukuIndukDetailPayload & { error?: string }) | null;
      if (!res.ok || !body) {
        throw new Error(body?.error || "Gagal memuat lembar Buku Induk siswa.");
      }
      setDetail(body);
    } catch (failure) {
      setDetailError(describeFetchError(failure, "Lembar Buku Induk siswa belum dapat dimuat."));
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const filteredItems = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.items.filter((item) => {
      if (kelasFilter !== "semua" && item.kelasId !== kelasFilter) return false;
      const stLower = item.status.trim().toLowerCase();
      if (statusFilter === "aktif" && stLower !== "aktif") return false;
      if (statusFilter === "alumni" && stLower !== "alumni" && stLower !== "lulus") return false;
      if (statusFilter === "lainnya" && (stLower === "aktif" || stLower === "alumni" || stLower === "lulus")) {
        return false;
      }
      if (jenjangFilter !== "semua") {
        const grp = normalizeJenjangGroup(item.jenjang, item.kelasNama);
        if (grp !== jenjangFilter) return false;
      }
      if (q) {
        const haystack = [
          item.nama,
          item.nisn,
          item.nik ?? "",
          item.kelasNama,
          item.namaAyah ?? "",
          item.namaIbu ?? "",
          item.sekolahAsal ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [data, search, kelasFilter, statusFilter, jenjangFilter]);

  const selectedIndex = useMemo(() => {
    if (!selectedSiswaId) return -1;
    return filteredItems.findIndex((item) => item.id === selectedSiswaId);
  }, [filteredItems, selectedSiswaId]);

  const todayFormatted = useMemo(
    () =>
      new Intl.DateTimeFormat("id-ID", {
        day: "numeric",
        month: "long",
        year: "numeric",
      }).format(new Date()),
    [],
  );

  const surfaceClass = isDark
    ? "rounded-2xl border border-slate-800 bg-slate-900/80 text-slate-100"
    : "rounded-2xl border border-slate-200/90 bg-white/95 text-slate-900 shadow-xs";

  const inputClass = isDark
    ? "rounded-xl border border-slate-700 bg-slate-950/75 px-3 py-2 text-xs text-white placeholder:text-slate-400"
    : "glass-input rounded-xl px-3 py-2 text-xs text-slate-900";

  // =======================================================
  // MODE DETAIL: LEMBAR BUKU INDUK PESERTA DIDIK (PRINTABLE)
  // =======================================================
  if (selectedSiswaId) {
    const photoUrl = detail?.biodata?.pasFotoUrl || detail?.siswa?.urlFotoIjazah || null;
    const ttlTempat = detail?.siswa?.tempatLahir || detail?.biodata?.tempatLahir || "";
    const ttlTanggal = detail?.siswa?.tanggalLahir || detail?.biodata?.tanggalLahir || null;
    const ttlDisplay =
      ttlTempat || ttlTanggal
        ? `${ttlTempat || "-"}${ttlTanggal ? `, ${formatDateId(ttlTanggal)}` : ""}`
        : "-";
    const alamatDisplay =
      [
        detail?.siswa?.alamatLengkap || detail?.biodata?.alamat,
        detail?.siswa?.desaKelurahan ? `Desa/Kel. ${detail.siswa.desaKelurahan}` : null,
        detail?.siswa?.kecamatan ? `Kec. ${detail.siswa.kecamatan}` : null,
      ]
        .filter((p): p is string => Boolean(p && p.trim()))
        .join(", ") || "-";

    const prevItem = selectedIndex > 0 ? filteredItems[selectedIndex - 1] : null;
    const nextItem =
      selectedIndex >= 0 && selectedIndex < filteredItems.length - 1 ? filteredItems[selectedIndex + 1] : null;
    const registerNumber =
      selectedIndex >= 0 ? filteredItems[selectedIndex].noRegister : null;

    return (
      <section className="space-y-4">
        <div className={`no-print flex flex-wrap items-center justify-between gap-3 p-4 ${surfaceClass}`}>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setSelectedSiswaId(null);
                setDetail(null);
                setDetailError("");
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                isDark
                  ? "border-slate-700 bg-slate-800 text-slate-100 hover:bg-slate-700"
                  : "border-slate-300 bg-slate-50 text-slate-800 hover:bg-slate-100"
              }`}
            >
              <ArrowLeft size={14} />
              Kembali ke Register Buku Induk
            </button>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={!prevItem || detailLoading}
                onClick={() => prevItem && void loadDetail(prevItem.id)}
                title="Siswa sebelumnya"
                className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-2 text-xs font-semibold disabled:opacity-40 ${
                  isDark
                    ? "border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
                    : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                <ChevronLeft size={14} />
                Sebelumnya
              </button>
              <button
                type="button"
                disabled={!nextItem || detailLoading}
                onClick={() => nextItem && void loadDetail(nextItem.id)}
                title="Siswa berikutnya"
                className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-2 text-xs font-semibold disabled:opacity-40 ${
                  isDark
                    ? "border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
                    : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                Berikutnya
                <ChevronRight size={14} />
              </button>
            </div>
          </div>

          <button
            type="button"
            disabled={detailLoading || !detail}
            onClick={() => window.print()}
            className="master-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs disabled:opacity-50"
          >
            <Printer size={14} />
            Cetak / Simpan PDF Lembar Buku Induk
          </button>
        </div>

        {detailError && (
          <div role="alert" className="no-print rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
            {detailError}
          </div>
        )}

        {detailLoading || !detail ? (
          <CardGridSkeleton count={3} columns={3} />
        ) : (
          <article className="print-sheet mx-auto max-w-[920px] rounded-2xl border border-slate-300 bg-white p-5 text-slate-900 shadow-xs sm:p-8">
            <KopSurat profile={buildKopSuratProfile(detail.kopSurat, detail.sekolah)} />

            <div className="mt-4 border-b-2 border-slate-800 pb-3 text-center">
              <h2 className="text-sm font-black uppercase tracking-wide text-slate-950 sm:text-base">
                Lembar Buku Induk Peserta Didik
              </h2>
              <p className="mt-0.5 text-xs font-semibold text-slate-700">
                Pendidikan Kesetaraan · {detail.sekolah.nama}
                {detail.sekolah.npsn ? ` (NPSN: ${detail.sekolah.npsn})` : ""}
              </p>
              <p className="mt-1 text-[11px] font-bold text-slate-600">
                No. Register: {registerNumber ? String(registerNumber).padStart(4, "0") : "-"} · NISN: {detail.siswa.nisn} · Status:{" "}
                <span className="uppercase text-slate-900">{detail.siswa.status}</span>
              </p>
            </div>

            {/* A. IDENTITAS WARGA BELAJAR + PAS FOTO */}
            <div className="mt-5 flex flex-col gap-4 sm:flex-row sm:items-start">
              <div className="min-w-0 flex-1">
                <h3 className="mb-2 border-b border-slate-300 pb-1 text-xs font-black uppercase tracking-wider text-slate-900">
                  A. Keterangan Pribadi Warga Belajar
                </h3>
                <table className="w-full border-collapse text-xs">
                  <tbody>
                    {[
                      ["Nama Lengkap", detail.siswa.nama],
                      ["Nama Panggilan", detail.biodata.namaPanggilan || "-"],
                      ["NISN", detail.siswa.nisn],
                      ["NIK / No. KK", `${detail.siswa.nik || "-"} / ${detail.siswa.noKk || "-"}`],
                      ["Tempat, Tanggal Lahir", ttlDisplay],
                      ["Jenis Kelamin", formatGender(detail.siswa.jenisKelamin || detail.biodata.jenisKelamin)],
                      ["Anak Ke-", detail.biodata.anakKe || "-"],
                      [
                        "Program / Rombel",
                        `${normalizeJenjangGroup(detail.siswa.jenjang, detail.kelasNama)} · ${detail.kelasNama}`,
                      ],
                      ["Alamat Lengkap", alamatDisplay],
                      ["No. Telepon / WA", detail.siswa.telepon || "-"],
                      ["Email", detail.siswa.email || "-"],
                    ].map(([label, value]) => (
                      <tr key={label}>
                        <td className="w-40 py-1 pr-2 align-top font-semibold text-slate-700">{label}</td>
                        <td className="w-3 py-1 align-top text-slate-600">:</td>
                        <td className="py-1 align-top font-medium text-slate-950">{value}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex shrink-0 flex-col items-center">
                <div className="flex h-36 w-28 items-center justify-center overflow-hidden rounded-lg border-2 border-slate-300 bg-slate-50 text-center">
                  {photoUrl ? (
                    <img
                      src={photoUrl}
                      alt={`Pas foto ${detail.siswa.nama}`}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span className="px-2 text-[11px] font-semibold text-slate-400">
                      Pas Foto
                      <br />3 × 4
                    </span>
                  )}
                </div>
                <span className="mt-1 text-[10px] font-semibold text-slate-500">Foto Peserta Didik</span>
              </div>
            </div>

            {/* B. KETERANGAN ORANG TUA / WALI & C. RIWAYAT MASUK */}
            <div className="mt-5 grid gap-5 sm:grid-cols-2">
              <div>
                <h3 className="mb-2 border-b border-slate-300 pb-1 text-xs font-black uppercase tracking-wider text-slate-900">
                  B. Keterangan Orang Tua / Wali
                </h3>
                <table className="w-full border-collapse text-xs">
                  <tbody>
                    {[
                      ["Nama Ayah", detail.siswa.namaAyah || "-"],
                      ["Pekerjaan Ayah", detail.siswa.pekerjaanAyah || "-"],
                      ["No. Telp Ayah", detail.siswa.teleponAyah || "-"],
                      ["Nama Ibu", detail.siswa.namaIbu || detail.siswa.namaIbuKandung || "-"],
                      ["Pekerjaan Ibu", detail.siswa.pekerjaanIbu || "-"],
                      ["No. Telp Ibu", detail.siswa.teleponIbu || "-"],
                      ["Nama Wali", detail.siswa.namaWali || detail.biodata.namaOrangTuaWali || "-"],
                      ["Pekerjaan Wali", detail.siswa.pekerjaanWali || detail.biodata.pekerjaanOrangTuaWali || "-"],
                      ["No. Telp Wali", detail.siswa.teleponWali || "-"],
                    ].map(([label, value]) => (
                      <tr key={label}>
                        <td className="w-32 py-1 pr-2 align-top font-semibold text-slate-700">{label}</td>
                        <td className="w-3 py-1 align-top text-slate-600">:</td>
                        <td className="py-1 align-top text-slate-950">{value}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div>
                <h3 className="mb-2 border-b border-slate-300 pb-1 text-xs font-black uppercase tracking-wider text-slate-900">
                  C. Riwayat Masuk &amp; Kelulusan
                </h3>
                <table className="w-full border-collapse text-xs">
                  <tbody>
                    {[
                      ["Tanggal Diterima", formatDateId(detail.siswa.tanggalMasuk || detail.biodata.tanggalMasuk)],
                      ["Semester Masuk", detail.biodata.semesterMasuk || "-"],
                      ["Jalur Pendaftaran", detail.siswa.jalurPendaftaran || (detail.biodata.isSiswaPindahan ? "Pindahan" : "-")],
                      ["Asal Sekolah / PKBM", detail.siswa.sekolahAsal || detail.biodata.asalLembaga || "-"],
                      ["NPSN Asal", detail.siswa.npsnAsal || "-"],
                      ["No. Ijazah Sebelumnya", detail.siswa.nomorIjazahTerakhir || "-"],
                      ["Keterangan Pindah", detail.biodata.keteranganPindah || "-"],
                      ["Status Saat Ini", detail.siswa.status],
                      [
                        "Transkrip / Kelulusan",
                        detail.siswa.transkripDiterbitkan
                          ? `Diterbitkan (${formatDateId(detail.siswa.transkripDiterbitkanPada)})`
                          : "Belum Diterbitkan",
                      ],
                    ].map(([label, value]) => (
                      <tr key={label}>
                        <td className="w-36 py-1 pr-2 align-top font-semibold text-slate-700">{label}</td>
                        <td className="w-3 py-1 align-top text-slate-600">:</td>
                        <td className="py-1 align-top text-slate-950">{value}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* D. RIWAYAT PERKEMBANGAN & NILAI AKADEMIK PER SEMESTER */}
            <div className="mt-6">
              <h3 className="mb-2 border-b border-slate-300 pb-1 text-xs font-black uppercase tracking-wider text-slate-900">
                D. Riwayat Perkembangan &amp; Nilai Akademik per Semester
              </h3>
              {detail.semesters.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-3 text-xs text-slate-600">
                  Belum ada rekaman nilai rapor atau presensi untuk warga belajar ini.
                </p>
              ) : (
                <div className="space-y-4">
                  {detail.semesters.map((sem, idx) => (
                    <div key={sem.tahunAjaranId} className="break-inside-avoid rounded-xl border border-slate-300 p-3">
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-1.5 text-xs">
                        <span className="font-extrabold text-slate-950">
                          Semester {idx + 1} — Tahun Ajaran {sem.tahunNama} ({sem.semester})
                        </span>
                        <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-700">
                          <span>
                            Kehadiran: H:{sem.kehadiran.hadir} · S:{sem.kehadiran.sakit} · I:{sem.kehadiran.izin} · A:
                            {sem.kehadiran.alpa}
                          </span>
                          <span>Rata-rata: {sem.rataRata !== null ? sem.rataRata.toFixed(1) : "-"}</span>
                          <span>Status: {formatStatusKenaikan(sem.statusKenaikan)}</span>
                        </div>
                      </div>

                      {sem.nilai.length > 0 ? (
                        <div className="overflow-x-auto">
                          <table className="w-full border-collapse border border-slate-300 text-xs">
                            <thead>
                              <tr className="bg-slate-100 text-slate-900">
                                <th className="w-9 border border-slate-300 px-2 py-1 text-center">No</th>
                                <th className="border border-slate-300 px-2 py-1 text-left">Mata Pelajaran</th>
                                <th className="w-14 border border-slate-300 px-2 py-1 text-center">KKM</th>
                                <th className="w-20 border border-slate-300 px-2 py-1 text-center">Mandiri</th>
                                <th className="w-24 border border-slate-300 px-2 py-1 text-center">Simulasi/CBT</th>
                                <th className="w-20 border border-slate-300 px-2 py-1 text-center">Nilai Akhir</th>
                              </tr>
                            </thead>
                            <tbody>
                              {sem.nilai.map((row, nIdx) => (
                                <tr key={row.mapelId}>
                                  <td className="border border-slate-300 px-2 py-1 text-center tabular-nums">
                                    {nIdx + 1}
                                  </td>
                                  <td className="border border-slate-300 px-2 py-1 font-medium">{row.mapelNama}</td>
                                  <td className="border border-slate-300 px-2 py-1 text-center tabular-nums">
                                    {row.kkm}
                                  </td>
                                  <td className="border border-slate-300 px-2 py-1 text-center tabular-nums">
                                    {row.nilaiMandiri}
                                  </td>
                                  <td className="border border-slate-300 px-2 py-1 text-center tabular-nums">
                                    {row.nilaiSimulasi}
                                  </td>
                                  <td className="border border-slate-300 px-2 py-1 text-center font-bold tabular-nums">
                                    {row.nilaiAkhir}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <p className="text-[11px] italic text-slate-500">
                          Belum ada nilai mata pelajaran tersimpan pada semester ini.
                        </p>
                      )}

                      {sem.catatanWali && (
                        <p className="mt-2 text-[11px] text-slate-700">
                          <span className="font-bold">Catatan Wali / Tutor:</span> {sem.catatanWali}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* BLOK TANDA TANGAN */}
            <div className="mt-8 flex justify-end break-inside-avoid">
              <div className="w-64 text-center text-xs">
                <p>
                  {detail.sekolah.kabupatenKota || "Tempat"}, {todayFormatted}
                </p>
                <p className="mt-0.5 font-semibold">Kepala {detail.sekolah.nama}</p>
                <div className="h-16" />
                <p className="font-extrabold underline">
                  {detail.sekolah.kepalaSekolah || "........................................"}
                </p>
              </div>
            </div>
          </article>
        )}
      </section>
    );
  }

  // =======================================================
  // MODE UTAMA: REGISTER BUKU INDUK PESERTA DIDIK
  // =======================================================
  return (
    <section className="space-y-4">
      <div className="no-print">
        <DashboardHero
          badge="ADMINISTRASI RESMI · PAKET REGULER+"
          title="Buku Induk Peserta Didik"
          description="Arsip permanen identitas warga belajar, orang tua/wali, riwayat masuk, rekap nilai rapor per semester, hingga kelulusan — siap cetak per siswa maupun register lembaga."
          action={
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void loadList()}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/15 px-3.5 py-2 text-xs font-bold text-white backdrop-blur-xs transition hover:bg-white/25 disabled:opacity-50"
              >
                <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
                Muat Ulang
              </button>
              <button
                type="button"
                disabled={loading || filteredItems.length === 0}
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-extrabold text-slate-950 shadow-xs transition hover:bg-amber-300 disabled:opacity-50"
              >
                <Printer size={14} />
                Cetak Register ({filteredItems.length})
              </button>
            </div>
          }
        />
      </div>

      {/* Ringkasan Statistik */}
      {data && (
        <div className="no-print grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { label: "Total Tercatat", value: data.summary.total, icon: BookMarked, tone: "text-sky-700 bg-sky-50" },
            { label: "Warga Belajar Aktif", value: data.summary.aktif, icon: UserCheck, tone: "text-emerald-700 bg-emerald-50" },
            { label: "Alumni / Lulus", value: data.summary.alumni, icon: GraduationCap, tone: "text-indigo-700 bg-indigo-50" },
            { label: "Cuti / Mutasi Lain", value: data.summary.lainnya, icon: Users, tone: "text-amber-700 bg-amber-50" },
          ].map((stat) => {
            const Icon = stat.icon;
            return (
              <div key={stat.label} className={`flex items-center gap-3 p-3.5 ${surfaceClass}`}>
                <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${stat.tone}`}>
                  <Icon size={18} />
                </div>
                <div className="min-w-0">
                  <p className={`truncate text-[11px] font-semibold ${isDark ? "text-slate-400" : "text-slate-600"}`}>
                    {stat.label}
                  </p>
                  <p className="text-lg font-black tabular-nums">{stat.value}</p>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Filter Bar */}
      <div className={`no-print space-y-3 p-4 ${surfaceClass}`}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="relative block">
            <Search size={14} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama, NISN, NIK, orang tua..."
              className={`w-full pl-8 ${inputClass}`}
            />
          </label>

          <select
            value={kelasFilter}
            onChange={(e) => setKelasFilter(e.target.value)}
            aria-label="Filter Rombel"
            className={`w-full ${inputClass}`}
          >
            <option value="semua">Semua Rombel / Kelas</option>
            {(data?.kelasList ?? []).map((k) => (
              <option key={k.id} value={k.id}>
                {k.nama}
              </option>
            ))}
          </select>

          <select
            value={jenjangFilter}
            onChange={(e) => setJenjangFilter(e.target.value)}
            aria-label="Filter Program"
            className={`w-full ${inputClass}`}
          >
            <option value="semua">Semua Program Kesetaraan</option>
            <option value="Paket A">Paket A (Setara SD)</option>
            <option value="Paket B">Paket B (Setara SMP)</option>
            <option value="Paket C">Paket C (Setara SMA)</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as "semua" | "aktif" | "alumni" | "lainnya")}
            aria-label="Filter Status"
            className={`w-full ${inputClass}`}
          >
            <option value="semua">Semua Status (Aktif &amp; Alumni)</option>
            <option value="aktif">Aktif</option>
            <option value="alumni">Alumni / Lulus</option>
            <option value="lainnya">Cuti / Mutasi Lain</option>
          </select>
        </div>
      </div>

      {error && (
        <div role="alert" className="no-print rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
          {error}
        </div>
      )}

      {loading && !data ? (
        <CardGridSkeleton count={3} columns={3} />
      ) : !data || filteredItems.length === 0 ? (
        <EmptyState
          title="Belum ada data peserta didik pada filter ini"
          description="Ubah kata kunci pencarian atau filter rombel/status untuk menampilkan daftar Buku Induk."
        />
      ) : (
        <>
          {/* Tampilan Kartu Mobile (< 768px) */}
          <div className="no-print space-y-2.5 md:hidden">
            {filteredItems.map((item) => (
              <div key={item.id} className={`p-3.5 ${surfaceClass}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[10px] font-bold text-slate-500">
                        #{String(item.noRegister).padStart(4, "0")}
                      </span>
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusBadgeClass(item.status)}`}>
                        {item.status}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-sm font-extrabold">{item.nama}</p>
                    <p className={`text-[11px] ${isDark ? "text-slate-400" : "text-slate-600"}`}>
                      NISN: {item.nisn} · {item.kelasNama}
                    </p>
                    <p className={`mt-0.5 text-[11px] ${isDark ? "text-slate-400" : "text-slate-500"}`}>
                      Rekam Rapor: {item.semesterNilaiCount} semester
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadDetail(item.id)}
                    className="shrink-0 rounded-xl bg-sky-700 px-3 py-2 text-[11px] font-extrabold text-white shadow-xs hover:bg-sky-800"
                  >
                    Buka Lembar
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Tampilan Tabel Desktop & Lembar Cetak Register Buku Induk */}
          <article className="print-sheet hidden rounded-2xl border border-slate-300 bg-white p-5 text-slate-900 shadow-xs md:block sm:p-6">
            <div className="print-only mb-4">
              <KopSurat profile={buildKopSuratProfile(data.kopSurat, data.sekolah)} />
            </div>
            <div className="mb-4 text-center">
              <h3 className="text-sm font-black uppercase tracking-wide text-slate-950 sm:text-base">
                Buku Induk Register Peserta Didik
              </h3>
              <p className="mt-0.5 text-xs text-slate-600">
                {data.sekolah.nama}
                {data.sekolah.npsn ? ` · NPSN ${data.sekolah.npsn}` : ""} · Menampilkan {filteredItems.length} peserta didik
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] border-collapse border border-slate-300 text-left text-xs">
                <thead>
                  <tr className="bg-slate-100 font-extrabold text-slate-900">
                    <th className="w-16 border border-slate-300 px-2.5 py-2 text-center">No. Reg</th>
                    <th className="w-28 border border-slate-300 px-2.5 py-2">NISN</th>
                    <th className="border border-slate-300 px-2.5 py-2">Nama Warga Belajar</th>
                    <th className="w-10 border border-slate-300 px-2 py-2 text-center">L/P</th>
                    <th className="border border-slate-300 px-2.5 py-2">Program / Rombel</th>
                    <th className="border border-slate-300 px-2.5 py-2">Orang Tua (Ayah / Ibu)</th>
                    <th className="w-20 border border-slate-300 px-2 py-2 text-center">Status</th>
                    <th className="w-20 border border-slate-300 px-2 py-2 text-center">Rapor</th>
                    <th className="no-print w-36 border border-slate-300 px-2 py-2 text-center">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredItems.map((item) => {
                    const jkShort =
                      (item.jenisKelamin ?? "").trim().toUpperCase().startsWith("L")
                        ? "L"
                        : (item.jenisKelamin ?? "").trim().toUpperCase().startsWith("P")
                          ? "P"
                          : "-";
                    const ortu = [item.namaAyah, item.namaIbu].filter(Boolean).join(" / ") || "-";
                    return (
                      <tr key={item.id} className="hover:bg-slate-50">
                        <td className="border border-slate-300 px-2.5 py-2 text-center font-mono text-[11px] font-bold">
                          {String(item.noRegister).padStart(4, "0")}
                        </td>
                        <td className="border border-slate-300 px-2.5 py-2 font-mono text-[11px]">{item.nisn}</td>
                        <td className="border border-slate-300 px-2.5 py-2 font-bold text-slate-950">{item.nama}</td>
                        <td className="border border-slate-300 px-2 py-2 text-center font-semibold">{jkShort}</td>
                        <td className="border border-slate-300 px-2.5 py-2">
                          <span className="font-semibold">
                            {normalizeJenjangGroup(item.jenjang, item.kelasNama)}
                          </span>{" "}
                          <span className="text-slate-600">· {item.kelasNama}</span>
                        </td>
                        <td className="border border-slate-300 px-2.5 py-2 text-slate-700">{ortu}</td>
                        <td className="border border-slate-300 px-2 py-2 text-center">
                          <span
                            className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusBadgeClass(
                              item.status,
                            )}`}
                          >
                            {item.status}
                          </span>
                        </td>
                        <td className="border border-slate-300 px-2 py-2 text-center font-semibold tabular-nums">
                          {item.semesterNilaiCount} sem
                        </td>
                        <td className="no-print border border-slate-300 px-2 py-2 text-center">
                          <button
                            type="button"
                            onClick={() => void loadDetail(item.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-sky-700 px-2.5 py-1.5 text-[11px] font-bold text-white transition hover:bg-sky-800"
                          >
                            <BookMarked size={12} />
                            Lihat &amp; Cetak
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="print-only mt-8 flex justify-end break-inside-avoid">
              <div className="w-64 text-center text-xs">
                <p>
                  {data.sekolah.kabupatenKota || "Tempat"}, {todayFormatted}
                </p>
                <p className="mt-0.5 font-semibold">Kepala {data.sekolah.nama}</p>
                <div className="h-16" />
                <p className="font-extrabold underline">
                  {data.sekolah.kepalaSekolah || "........................................"}
                </p>
              </div>
            </div>
          </article>
        </>
      )}
    </section>
  );
}
