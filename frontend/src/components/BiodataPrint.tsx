import { useEffect, useRef, useState } from "react";
import { Camera, Printer } from "lucide-react";
import type { SchoolProfile } from "./schoolProfile";

export type BiodataPrintStudent = {
  id: string;
  nama: string;
  namaPanggilan?: string | null;
  nisn?: string | null;
  nis?: string | null;
  nik?: string | null;
  noRegistrasi?: string | null;
  jenjang?: string | null;
  kelasNama?: string | null;
  status?: string | null;
  email?: string | null;
  telepon?: string | null;
  tempatLahir?: string | null;
  tanggalLahir?: string | null;
  jenisKelamin?: string | null;
  agama?: string | null;
  anakKe?: string | null;
  jumlahSaudara?: string | null;
  statusDalamKeluarga?: string | null;
  kewarganegaraan?: string | null;
  alamat?: string | null;
  namaAyah?: string | null;
  ttlAyah?: string | null;
  pekerjaanAyah?: string | null;
  namaIbu?: string | null;
  ttlIbu?: string | null;
  pekerjaanIbu?: string | null;
  namaOrangTuaWali?: string | null;
  pekerjaanOrangTuaWali?: string | null;
  asalLembaga?: string | null;
  npsnAsal?: string | null;
  tanggalMasuk?: string | null;
  semesterMasuk?: string | null;
  jalurPendaftaran?: string | null;
  keteranganPindah?: string | null;
  isSiswaPindahan?: boolean;
  pekerjaanWargaBelajar?: string | null;
  tahunLulusPutus?: string | null;
  pasFotoUrl?: string | null;
  tandaTanganUrl?: string | null;
  tandaTanganTanggal?: string | null;
};

export type BiodataPrintProps = {
  student: BiodataPrintStudent;
  school: SchoolProfile & {
    nipKepala?: string | null;
    nuptkKepala?: string | null;
    jabatanKepala?: string | null;
  };
  tenantKey?: string;
  onUploadPhoto?: (file: File) => void | Promise<void>;
  uploadingPhoto?: boolean;
};

function formatTanggalIndo(raw?: string | null): string {
  if (!raw || !raw.trim()) return "-";
  const trimmed = raw.trim();
  const dt = new Date(/^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? `${trimmed}T00:00:00` : trimmed);
  if (Number.isNaN(dt.getTime())) return trimmed;
  return dt.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
}

function normalizeGender(raw?: string | null): string {
  const val = (raw ?? "").trim().toLowerCase();
  if (!val) return "-";
  if (val === "l" || val === "lk" || val.startsWith("laki") || val === "pria") return "Laki-laki";
  if (val === "p" || val === "pr" || val.startsWith("perempuan") || val.startsWith("wanita")) return "Perempuan";
  return raw!.trim();
}

function inferProgramBadge(jenjang?: string | null, kelasNama?: string | null): string {
  const combined = `${jenjang ?? ""} ${kelasNama ?? ""}`.toLowerCase();
  if (/paket\s*a\b|kelas\s*[1-6]\b/.test(combined)) return "E-RAPOR PKBM • PROGRAM KESETARAAN (PAKET A)";
  if (/paket\s*b\b|kelas\s*[7-9]\b/.test(combined)) return "E-RAPOR PKBM • PROGRAM KESETARAAN (PAKET B)";
  if (/paket\s*c\b|kelas\s*1[0-2]\b/.test(combined)) return "E-RAPOR PKBM • PROGRAM KESETARAAN (PAKET C)";
  if (jenjang?.trim()) return `E-RAPOR PKBM • PROGRAM KESETARAAN (${jenjang.trim().toUpperCase()})`;
  return "E-RAPOR PKBM • PROGRAM KESETARAAN (PAKET A / B / C)";
}

function buildCityDateLine(cityRaw?: string | null, dateRaw?: string | null): string {
  const city = (cityRaw ?? "").trim().replace(/,+\s*$/, "");
  const formattedDate = formatTanggalIndo(dateRaw);
  if (!city) return formattedDate === "-" ? "" : formattedDate;
  if (formattedDate === "-") return city;
  if (formattedDate.toLowerCase().includes(city.toLowerCase())) return formattedDate;
  return `${city}, ${formattedDate}`;
}

export function BiodataPrint({
  student,
  school,
  tenantKey,
  onUploadPhoto,
  uploadingPhoto = false,
}: BiodataPrintProps) {
  const storageKey = `siput_pkbm_biodata_kop_${(tenantKey || school.npsn || school.nama || "default")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")}`;

  const [useKopSurat, setUseKopSurat] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem(storageKey);
      return saved === null ? true : saved === "1";
    } catch {
      return true;
    }
  });

  const photoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(storageKey);
      setUseKopSurat(saved === null ? true : saved === "1");
    } catch {
      setUseKopSurat(true);
    }
  }, [storageKey]);

  function toggleKopSurat() {
    setUseKopSurat((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(storageKey, next ? "1" : "0");
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }

  const schoolName = school.nama?.trim() || "PKBM";
  const schoolAddress = [school.alamatLengkap, school.kabupatenKota, school.provinsi]
    .map((v) => (v ?? "").trim())
    .filter(Boolean)
    .join(", ");
  const addressNpsnLine = [schoolAddress, school.npsn?.trim() ? `NPSN: ${school.npsn.trim()}` : ""]
    .filter(Boolean)
    .join(" • ");
  const contactLine = [
    school.emailSekolah?.trim() ? `Email: ${school.emailSekolah.trim()}` : "",
    school.teleponWa?.trim() ? `Telp: ${school.teleponWa.trim()}` : "",
    school.websiteSekolah?.trim() || "",
  ]
    .filter(Boolean)
    .join(" | ");

  const identityNumbers = [student.nik?.trim(), student.nisn?.trim(), student.nis?.trim()].filter(Boolean).join(" / ") || "-";
  const ttlText = [
    student.tempatLahir?.trim(),
    student.tanggalLahir?.trim() ? formatTanggalIndo(student.tanggalLahir) : "",
  ]
    .filter(Boolean)
    .join(", ") || "-";

  const familyOrderParts = [
    student.anakKe?.trim() ? `Anak ke-${student.anakKe.trim()}` : "",
    student.jumlahSaudara?.trim() ? `${student.jumlahSaudara.trim()} bersaudara` : "",
    student.statusDalamKeluarga?.trim() || "",
  ].filter(Boolean);
  const familyOrderText = familyOrderParts.length > 0 ? familyOrderParts.join(" / ") : "-";

  const programParts = [
    student.jenjang?.trim(),
    student.kelasNama?.trim(),
    student.status?.trim() || "Aktif",
  ].filter((part, idx, arr) => Boolean(part) && arr.indexOf(part) === idx);
  const programText = programParts.join(" • ") || "-";

  const addressPhoneText = [
    student.alamat?.trim(),
    student.telepon?.trim() ? `HP/WA: ${student.telepon.trim()}` : "",
  ]
    .filter(Boolean)
    .join(" • ") || "-";

  // Fallback cerdas untuk Ayah & Ibu jika tersimpan di field gabungan namaOrangTuaWali ("Ayah / Ibu")
  const splitParent = (raw?: string | null): [string, string] => {
    const parts = (raw ?? "")
      .split("/")
      .map((s) => s.trim())
      .filter(Boolean);
    return [parts[0] ?? "", parts[1] ?? ""];
  };
  const [fallbackFatherName, fallbackMotherName] = splitParent(student.namaOrangTuaWali);
  const [fallbackFatherJob, fallbackMotherJob] = splitParent(student.pekerjaanOrangTuaWali);

  const fatherName = student.namaAyah?.trim() || fallbackFatherName || "-";
  const fatherTtl = student.ttlAyah?.trim() || "-";
  const fatherJob = student.pekerjaanAyah?.trim() || fallbackFatherJob || "-";

  const motherName = student.namaIbu?.trim() || fallbackMotherName || "-";
  const motherTtl = student.ttlIbu?.trim() || "-";
  const motherJob = student.pekerjaanIbu?.trim() || fallbackMotherJob || "-";

  const asalLembagaText = [
    student.asalLembaga?.trim(),
    student.npsnAsal?.trim() ? `NPSN: ${student.npsnAsal.trim()}` : "",
  ]
    .filter(Boolean)
    .join(" • ") || "-";

  const entryInfoText = [
    student.jalurPendaftaran?.trim(),
    student.tanggalMasuk?.trim() ? formatTanggalIndo(student.tanggalMasuk) : "",
    student.semesterMasuk?.trim(),
  ]
    .filter(Boolean)
    .join(" • ") || "-";

  const extraPkbmRows: Array<{ label: string; value: string }> = [
    { label: "1. Asal Satuan Pendidikan / Lembaga", value: asalLembagaText },
    { label: "2. Jalur / Tanggal & Semester Masuk", value: entryInfoText },
  ];
  if (student.tahunLulusPutus?.trim()) {
    extraPkbmRows.push({ label: "3. Tahun Lulus / Putus Sekolah", value: student.tahunLulusPutus.trim() });
  }
  if (student.pekerjaanWargaBelajar?.trim()) {
    extraPkbmRows.push({
      label: `${extraPkbmRows.length + 1}. Pekerjaan Warga Belajar`,
      value: student.pekerjaanWargaBelajar.trim(),
    });
  }
  extraPkbmRows.push({
    label: `${extraPkbmRows.length + 1}. Status Mutasi / Keterangan Tambahan`,
    value:
      student.keteranganPindah?.trim() ||
      (student.isSiswaPindahan ? "Peserta Didik Pindahan / Mutasi" : "Peserta Didik Reguler"),
  });

  const regNumber = student.noRegistrasi?.trim() || student.nisn?.trim() || "";
  const cityDateLine = buildCityDateLine(school.kabupatenKota, student.tandaTanganTanggal || new Date().toISOString().slice(0, 10));
  const headTitle = school.jabatanKepala?.trim() || "Kepala PKBM";
  const headName = school.namaKetuaPkbm?.trim() || "Kepala PKBM";
  const headIdNumber = school.nipKepala?.trim() || school.nuptkKepala?.trim() || "";

  return (
    <div className="space-y-4">
      <style>{`
        @page {
          size: A4 portrait !important;
          margin: 8mm 12mm !important;
        }
        @media print {
          html, body {
            background: #ffffff !important;
            margin: 0 !important;
            padding: 0 !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          body * {
            visibility: hidden !important;
          }
          .no-print,
          header,
          nav,
          aside,
          button {
            display: none !important;
          }
          dialog.glass-dialog,
          dialog.glass-dialog[open] {
            position: static !important;
            inset: auto !important;
            width: 100% !important;
            max-width: none !important;
            max-height: none !important;
            height: auto !important;
            margin: 0 !important;
            padding: 0 !important;
            border: none !important;
            box-shadow: none !important;
            background: #ffffff !important;
            overflow: visible !important;
          }
          dialog.glass-dialog::backdrop {
            display: none !important;
          }
          #biodata-print-view,
          #biodata-print-view * {
            visibility: visible !important;
          }
          #biodata-print-view .biodata-kop-surat {
            display: block !important;
          }
          #biodata-print-view {
            position: fixed !important;
            top: 0 !important;
            left: 0 !important;
            right: 0 !important;
            width: 100% !important;
            max-width: 184mm !important;
            min-height: 268mm !important;
            max-height: 277mm !important;
            margin: 0 auto !important;
            padding: 0 !important;
            border: none !important;
            border-radius: 0 !important;
            box-shadow: none !important;
            background: #ffffff !important;
            display: flex !important;
            flex-direction: column !important;
            justify-content: space-between !important;
            overflow: visible !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          #biodata-print-view table.biodata-print-table {
            font-size: 9.5pt !important;
            line-height: 1.45 !important;
          }
          #biodata-print-view table.biodata-print-table td {
            padding: 5.5px 8px !important;
          }
          #biodata-print-view table.biodata-print-table th {
            padding: 6px 8px !important;
          }
          #biodata-print-view .biodata-photo-box {
            width: 3cm !important;
            height: 4cm !important;
          }
          #biodata-print-view .biodata-sign-block {
            width: 6.5cm !important;
          }
          #biodata-print-view .biodata-sign-space {
            height: 1.6cm !important;
          }
        }
      `}</style>

      {/* 1. TOP CONTROL BAR */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
        <div>
          <h3 className="text-sm font-extrabold text-slate-900">
            Lembar Biodata Warga Belajar (Siap Cetak A4)
          </h3>
          <p className="text-[11px] text-slate-500">
            Atur kop surat atau foto 3×4, lalu klik Cetak / Simpan PDF untuk mencetak sesuai tampilan di bawah.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Switch Toggle Pakai Kop Surat */}
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 select-none">
            <span>Pakai Kop Surat</span>
            <button
              type="button"
              role="switch"
              aria-checked={useKopSurat}
              onClick={toggleKopSurat}
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                useKopSurat ? "bg-[#00897B]" : "bg-slate-300"
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                  useKopSurat ? "translate-x-4.5" : "translate-x-1"
                }`}
              />
            </button>
          </label>

          {/* Tombol Ganti Foto 3x4 */}
          {onUploadPhoto && (
            <>
              <input
                ref={photoInputRef}
                type="file"
                accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void onUploadPhoto(file);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                disabled={uploadingPhoto}
                onClick={() => photoInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
              >
                <Camera size={14} />
                {uploadingPhoto ? "Memproses..." : "Ganti Foto 3x4"}
              </button>
            </>
          )}

          {/* Tombol Utama Cetak Biodata (#00897B) */}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#00897B] px-4 py-2 text-xs font-extrabold text-white shadow-xs transition hover:bg-[#00796B]"
          >
            <Printer size={14} />
            Cetak / Simpan PDF
          </button>
        </div>
      </div>

      {/* 2. PAPER CANVAS A4 */}
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-slate-100/80 p-3 sm:p-5">
        <article
          id="biodata-print-view"
          className="mx-auto flex min-h-[268mm] w-full max-w-[184mm] flex-col justify-between rounded-xl border border-slate-300 bg-white px-6 py-5 text-slate-900 shadow-sm"
        >
          <div>
            {/* 3. KOP SURAT (gunakan div agar tidak tersembunyi oleh rule @media print header) */}
            {useKopSurat && (
              <div className="biodata-kop-surat mb-4 border-b-4 border-double border-black pb-3">
                <div className="grid grid-cols-[75px_1fr_75px] items-center gap-3">
                  <div className="flex h-[75px] w-[75px] items-center justify-center">
                    {school.logoUrl ? (
                      <img
                        src={school.logoUrl}
                        alt={`Logo ${schoolName}`}
                        className="max-h-[75px] max-w-[75px] object-contain"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-slate-800 text-xl font-black text-slate-900">
                        {schoolName.charAt(0).toUpperCase()}
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 text-center leading-snug">
                    {school.namaYayasan?.trim() && (
                      <p className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-slate-700">
                        {school.namaYayasan.trim()}
                      </p>
                    )}
                    <h1 className="mt-0.5 text-base font-black uppercase tracking-wide text-black sm:text-lg">
                      {schoolName}
                    </h1>
                    {addressNpsnLine && (
                      <p className="mt-1 text-[10px] font-medium text-slate-700">{addressNpsnLine}</p>
                    )}
                    {contactLine && (
                      <p className="mt-0.5 text-[9.5px] text-slate-600">{contactLine}</p>
                    )}
                  </div>

                  <div className="flex h-[75px] w-[75px] items-center justify-center">
                    {school.logoYayasanUrl ? (
                      <img
                        src={school.logoYayasanUrl}
                        alt="Logo Yayasan"
                        className="max-h-[75px] max-w-[75px] object-contain"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <span aria-hidden="true" className="block h-full w-full" />
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* 4. JUDUL DOKUMEN */}
            <div className="mb-4 text-center">
              <h2 className="text-sm font-black uppercase tracking-[0.06em] text-slate-950">
                LEMBAR BIODATA WARGA BELAJAR
              </h2>
              <div className="mt-1.5 flex justify-center">
                <span className="inline-block rounded-full border border-[#00897B]/30 bg-[#00897B]/10 px-3 py-0.5 text-[9.5px] font-extrabold uppercase tracking-wider text-[#00695C]">
                  {inferProgramBadge(student.jenjang, student.kelasNama)}
                </span>
              </div>
              {regNumber && (
                <p className="mt-1 text-[10.5px] font-semibold text-slate-600">
                  Nomor Induk / NISN: <span className="font-mono font-bold text-slate-900">{regNumber}</span>
                </p>
              )}
            </div>

            {/* 5. TABEL BIODATA 3 SECTION */}
            <table className="biodata-print-table w-full table-fixed border-collapse border-x-0 border-y border-slate-300 text-xs leading-relaxed">
              <colgroup>
                <col style={{ width: "38%" }} />
                <col style={{ width: "20px" }} />
                <col />
              </colgroup>
              <tbody className="divide-y divide-slate-200/80">
                {/* SECTION A */}
                <tr className="bg-slate-100/90">
                  <th
                    colSpan={3}
                    className="border-y border-slate-300 px-2 py-2 text-left text-[10.5px] font-extrabold uppercase tracking-wider text-slate-800"
                  >
                    A. IDENTITAS WARGA BELAJAR
                  </th>
                </tr>
                <tr>
                  <td className="px-2 py-2 align-top text-slate-700">1. Nama Lengkap</td>
                  <td className="px-1 py-2 text-center align-top text-slate-700">:</td>
                  <td className="px-2 py-2 align-top font-extrabold uppercase text-slate-950">
                    {student.nama || "-"}
                  </td>
                </tr>
                <tr>
                  <td className="px-2 py-2 align-top text-slate-700">2. Nama Panggilan</td>
                  <td className="px-1 py-2 text-center align-top text-slate-700">:</td>
                  <td className="px-2 py-2 align-top font-semibold text-slate-900">
                    {student.namaPanggilan?.trim() || "-"}
                  </td>
                </tr>
                <tr>
                  <td className="px-2 py-2 align-top text-slate-700">3. NIK / NISN / NIS</td>
                  <td className="px-1 py-2 text-center align-top text-slate-700">:</td>
                  <td className="px-2 py-2 align-top font-mono font-semibold text-slate-900">{identityNumbers}</td>
                </tr>
                <tr>
                  <td className="px-2 py-2 align-top text-slate-700">4. Tempat, Tanggal Lahir</td>
                  <td className="px-1 py-2 text-center align-top text-slate-700">:</td>
                  <td className="px-2 py-2 align-top font-semibold text-slate-900">{ttlText}</td>
                </tr>
                <tr>
                  <td className="px-2 py-2 align-top text-slate-700">5. Jenis Kelamin</td>
                  <td className="px-1 py-2 text-center align-top text-slate-700">:</td>
                  <td className="px-2 py-2 align-top font-semibold text-slate-900">
                    {normalizeGender(student.jenisKelamin)}
                  </td>
                </tr>
                <tr>
                  <td className="px-2 py-2 align-top text-slate-700">6. Agama</td>
                  <td className="px-1 py-2 text-center align-top text-slate-700">:</td>
                  <td className="px-2 py-2 align-top font-semibold text-slate-900">
                    {student.agama?.trim() || "-"}
                  </td>
                </tr>
                <tr>
                  <td className="px-2 py-2 align-top text-slate-700">
                    7. Anak Ke- / Jumlah Saudara / Status
                  </td>
                  <td className="px-1 py-2 text-center align-top text-slate-700">:</td>
                  <td className="px-2 py-2 align-top font-semibold text-slate-900">{familyOrderText}</td>
                </tr>
                <tr>
                  <td className="px-2 py-2 align-top text-slate-700">8. Kewarganegaraan</td>
                  <td className="px-1 py-2 text-center align-top text-slate-700">:</td>
                  <td className="px-2 py-2 align-top font-semibold text-slate-900">
                    {student.kewarganegaraan?.trim() || "Indonesia"}
                  </td>
                </tr>
                <tr>
                  <td className="px-2 py-2 align-top text-slate-700">9. Program / Rombel / Status</td>
                  <td className="px-1 py-2 text-center align-top text-slate-700">:</td>
                  <td className="px-2 py-2 align-top font-semibold text-slate-900">{programText}</td>
                </tr>
                <tr>
                  <td className="px-2 py-2 align-top text-slate-700">10. Alamat &amp; No. HP/WA</td>
                  <td className="px-1 py-2 text-center align-top text-slate-700">:</td>
                  <td className="px-2 py-2 align-top font-semibold text-slate-900 break-words">
                    {addressPhoneText}
                  </td>
                </tr>

                {/* SECTION B */}
                <tr className="bg-slate-100/90">
                  <th
                    colSpan={3}
                    className="border-y border-slate-300 px-2 py-2 text-left text-[10.5px] font-extrabold uppercase tracking-wider text-slate-800"
                  >
                    B. IDENTITAS ORANG TUA / WALI
                  </th>
                </tr>
                <tr className="bg-slate-50/70">
                  <td colSpan={3} className="px-2 py-1.5 font-bold text-slate-800">
                    1. Ayah kandung/tiri/angkat/wali*)
                  </td>
                </tr>
                <tr>
                  <td className="pl-5 pr-2 py-2 align-top text-slate-700">a. Nama</td>
                  <td className="px-1 py-2 text-center align-top text-slate-700">:</td>
                  <td className="px-2 py-2 align-top font-semibold text-slate-900">{fatherName}</td>
                </tr>
                <tr>
                  <td className="pl-5 pr-2 py-2 align-top text-slate-700">b. Tempat, Tanggal Lahir</td>
                  <td className="px-1 py-2 text-center align-top text-slate-700">:</td>
                  <td className="px-2 py-2 align-top font-semibold text-slate-900">{fatherTtl}</td>
                </tr>
                <tr>
                  <td className="pl-5 pr-2 py-2 align-top text-slate-700">c. Pekerjaan Ayah</td>
                  <td className="px-1 py-2 text-center align-top text-slate-700">:</td>
                  <td className="px-2 py-2 align-top font-semibold text-slate-900">{fatherJob}</td>
                </tr>
                <tr className="bg-slate-50/70">
                  <td colSpan={3} className="px-2 py-1.5 font-bold text-slate-800">
                    2. Ibu kandung/tiri/angkat/wali*)
                  </td>
                </tr>
                <tr>
                  <td className="pl-5 pr-2 py-2 align-top text-slate-700">a. Nama</td>
                  <td className="px-1 py-2 text-center align-top text-slate-700">:</td>
                  <td className="px-2 py-2 align-top font-semibold text-slate-900">{motherName}</td>
                </tr>
                <tr>
                  <td className="pl-5 pr-2 py-2 align-top text-slate-700">b. Tempat, Tanggal Lahir</td>
                  <td className="px-1 py-2 text-center align-top text-slate-700">:</td>
                  <td className="px-2 py-2 align-top font-semibold text-slate-900">{motherTtl}</td>
                </tr>
                <tr>
                  <td className="pl-5 pr-2 py-2 align-top text-slate-700">c. Pekerjaan Ibu</td>
                  <td className="px-1 py-2 text-center align-top text-slate-700">:</td>
                  <td className="px-2 py-2 align-top font-semibold text-slate-900">{motherJob}</td>
                </tr>

                {/* SECTION C */}
                <tr className="bg-slate-100/90">
                  <th
                    colSpan={3}
                    className="border-y border-slate-300 px-2 py-2 text-left text-[10.5px] font-extrabold uppercase tracking-wider text-slate-800"
                  >
                    C. RIWAYAT PENDIDIKAN / DATA TAMBAHAN PKBM
                  </th>
                </tr>
                {extraPkbmRows.map((row) => (
                  <tr key={row.label}>
                    <td className="px-2 py-2 align-top text-slate-700">{row.label}</td>
                    <td className="px-1 py-2 text-center align-top text-slate-700">:</td>
                    <td className="px-2 py-2 align-top font-semibold text-slate-900 break-words">{row.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* 6. FOOTER TANDA TANGAN, FOTO 3x4 & GARIS DASAR A4 */}
          <div className="mt-4">
            <div className="flex items-end justify-between gap-6">
              {/* Kiri: Pas Foto 3cm x 4cm */}
              <div className="flex flex-col items-center">
                <div
                  className="biodata-photo-box flex items-center justify-center overflow-hidden border border-[#475569] bg-slate-50"
                  style={{ width: "3cm", height: "4cm" }}
                >
                  {student.pasFotoUrl ? (
                    <img
                      src={student.pasFotoUrl}
                      alt={`Pas foto ${student.nama}`}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="px-2 text-center text-[9px] font-semibold leading-tight text-slate-400">
                      <p className="font-bold text-slate-500">FOTO SISWA</p>
                      <p className="mt-1">Ukuran 3x4</p>
                    </div>
                  )}
                </div>
                <span className="mt-1 text-[9px] font-medium text-slate-500">Foto Resmi (3x4)</span>
              </div>

              {/* Kanan: Blok Tanda Tangan Kepala/Ketua PKBM */}
              <div className="biodata-sign-block text-center text-[11px] leading-tight" style={{ width: "6.5cm" }}>
                {cityDateLine && <p className="text-slate-700">{cityDateLine}</p>}
                <p className="mt-0.5 font-bold text-slate-900">{headTitle}</p>
                <div
                  className="biodata-sign-space my-1 flex items-center justify-center"
                  style={{ height: "1.6cm" }}
                >
                  {student.tandaTanganUrl ? (
                    <img
                      src={student.tandaTanganUrl}
                      alt="Tanda tangan pengesahan"
                      className="max-h-full max-w-full object-contain"
                    />
                  ) : null}
                </div>
                <p className="font-extrabold underline text-slate-950">{headName}</p>
                <p className="mt-0.5 text-[10px] text-slate-600">
                  {headIdNumber ? `NIP/NUPTK. ${headIdNumber}` : "NIP/NUPTK. -"}
                </p>
              </div>
            </div>

            {/* Pinned footer bar */}
            <div className="mt-4 flex items-center justify-between border-t border-slate-200 pt-1.5 text-[9px] text-slate-400">
              <span>{schoolName} • Lembar Biodata Warga Belajar</span>
              <span>*) Coret yang tidak perlu • Dicetak melalui SIPUT PKBM</span>
            </div>
          </div>
        </article>
      </div>
    </div>
  );
}
