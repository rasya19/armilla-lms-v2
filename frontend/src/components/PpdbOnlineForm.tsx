import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Calendar,
  Camera,
  CheckCircle2,
  ChevronDown,
  GraduationCap,
  Loader2,
  MapPin,
  Search,
  Sparkles,
  User,
  Users,
  X,
} from "lucide-react";
import { describeFetchError, fetchWithTimeout, isCallerAborted } from "./fetchWithTimeout";

type RegionOption = {
  id: string;
  name: string;
};

type KkOcrCandidate = {
  nama_lengkap: string;
  nama_panggilan?: string;
  nik: string;
  tempat_lahir: string;
  tanggal_lahir: string;
  jenis_kelamin: "Laki-laki" | "Perempuan" | "";
  hubungan_keluarga?: string;
};

type KkOcrResponseData = {
  nama_ayah: string;
  nama_ibu: string;
  alamat_domisili: string;
  provinsi: string;
  kabupaten: string;
  kecamatan: string;
  candidates: KkOcrCandidate[];
};

export type PpdbSubmittedReceipt = {
  noDaftar: string;
  nama: string;
  nik: string;
  nisn: string;
  tempatLahir: string;
  tanggalLahir: string;
  jenisKelamin: "L" | "P";
  jenjang: string;
  telepon: string;
  asalSekolah: string;
  alamatLengkap: string;
  namaAyah: string;
  namaIbu: string;
};

type PpdbOnlineFormProps = {
  slug: string;
  schoolName: string;
  initialJenjang?: string;
  isDark?: boolean;
  accentButtonStyle?: React.CSSProperties;
  onCancel?: () => void;
  onSubmitted?: (receipt: PpdbSubmittedReceipt) => void;
};

function normalizeRegionText(value: string): string {
  return value
    .toLowerCase()
    .replace(/\b(?:provinsi|prov\.?|propinsi|kabupaten|kab\.?|kota|kecamatan|kec\.?)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function findBestRegionMatch(list: RegionOption[], query: string): RegionOption | null {
  const target = normalizeRegionText(query);
  if (!target) return null;
  const exact = list.find((item) => normalizeRegionText(item.name) === target);
  if (exact) return exact;
  const contains = list.find((item) => {
    const norm = normalizeRegionText(item.name);
    return norm.includes(target) || target.includes(norm);
  });
  return contains ?? null;
}

function cleanDomisiliClient(raw: string): string {
  if (!raw) return "";
  return raw
    .replace(/\b(?:kecamatan|kec\.?)\s+[a-z0-9\s.-]+/gi, "")
    .replace(/\b(?:kabupaten|kab\.?|kota)\s+[a-z0-9\s.-]+/gi, "")
    .replace(/\b(?:provinsi|prov\.?|propinsi)\s+[a-z0-9\s.-]+/gi, "")
    .replace(/\b\d{5}\b/g, "")
    .replace(/\s*,\s*,+/g, ", ")
    .replace(/^[\s,.-]+|[\s,.-]+$/g, "")
    .replace(/\s{2,}/g, " ")
    .replace(/,\s*$/, "")
    .trim();
}

function formatDdMmYyyyInput(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}-${digits.slice(2)}`;
  return `${digits.slice(0, 2)}-${digits.slice(2, 4)}-${digits.slice(4)}`;
}

function ddMmYyyyToIso(dmy: string): string {
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(dmy.trim());
  if (!m) return "";
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1920 || year > 2100) return "";
  const candidate = new Date(Date.UTC(year, month - 1, day));
  if (
    candidate.getUTCFullYear() !== year ||
    candidate.getUTCMonth() !== month - 1 ||
    candidate.getUTCDate() !== day
  ) {
    return "";
  }
  return `${m[3]}-${m[2]}-${m[1]}`;
}

function isoToDdMmYyyy(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return "";
  return `${m[3]}-${m[2]}-${m[1]}`;
}

function parseRegionPayload(body: unknown): RegionOption[] {
  if (!body || typeof body !== "object" || !("data" in body)) return [];
  const raw = (body as { data?: unknown }).data;
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (item): item is RegionOption =>
      Boolean(item) &&
      typeof item === "object" &&
      typeof (item as RegionOption).id === "string" &&
      typeof (item as RegionOption).name === "string",
  );
}

async function compressImageFile(file: File, maxDimension = 1600, quality = 0.85): Promise<{ base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Gagal membaca file gambar Kartu Keluarga."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("File bukan gambar yang valid."));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Browser tidak mendukung kompresi gambar."));
          return;
        }
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL("image/jpeg", quality);
        resolve({ base64: dataUrl, mimeType: "image/jpeg" });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function SearchableRegionSelect({
  label,
  valueId,
  valueName,
  options,
  disabled,
  loading,
  placeholder,
  isDark,
  onSelect,
}: {
  label: string;
  valueId: string;
  valueName: string;
  options: RegionOption[];
  disabled?: boolean;
  loading?: boolean;
  placeholder: string;
  isDark: boolean;
  onSelect: (opt: RegionOption | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => o.name.toLowerCase().includes(q));
  }, [options, query]);

  return (
    <div ref={containerRef} className="relative">
      <span className={`block text-xs font-bold ${isDark ? "text-slate-200" : "text-slate-800"}`}>
        {label} <span className="text-rose-500">*</span>
      </span>
      <button
        type="button"
        disabled={disabled || loading}
        onClick={() => {
          setOpen((v) => !v);
          setQuery("");
        }}
        className={`mt-1.5 flex w-full items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-sm transition focus:outline-none focus:ring-2 focus:ring-sky-500/40 disabled:cursor-not-allowed disabled:opacity-60 ${
          isDark
            ? "border-slate-700 bg-slate-950/75 text-slate-100"
            : "border-slate-300 bg-white text-slate-900"
        }`}
      >
        <span className={`truncate ${valueName ? "font-medium" : "text-slate-400"}`}>
          {loading ? "Memuat..." : valueName || placeholder}
        </span>
        <ChevronDown size={15} className="shrink-0 opacity-60" aria-hidden="true" />
      </button>

      {open && !disabled && (
        <div
          className={`absolute left-0 right-0 z-50 mt-1.5 overflow-hidden rounded-xl border shadow-xl ${
            isDark ? "border-slate-700 bg-slate-900 text-slate-100" : "border-slate-200 bg-white text-slate-900"
          }`}
        >
          <div className={`border-b p-2 ${isDark ? "border-slate-800" : "border-slate-100"}`}>
            <div className="relative">
              <Search size={13} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Cari ${label.toLowerCase()}...`}
                className={`w-full rounded-lg border py-1.5 pr-2.5 pl-8 text-xs focus:outline-none ${
                  isDark
                    ? "border-slate-700 bg-slate-950 text-white placeholder:text-slate-400"
                    : "border-slate-200 bg-slate-50 text-slate-900 placeholder:text-slate-400"
                }`}
              />
            </div>
          </div>
          <ul className="max-h-52 overflow-y-auto p-1 text-xs">
            {filtered.length === 0 ? (
              <li className="px-3 py-2 text-center text-slate-400">Tidak ditemukan</li>
            ) : (
              filtered.map((opt) => {
                const selected = opt.id === valueId;
                return (
                  <li key={opt.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onSelect(opt);
                        setOpen(false);
                        setQuery("");
                      }}
                      className={`w-full rounded-lg px-3 py-2 text-left transition cursor-pointer ${
                        selected
                          ? isDark
                            ? "bg-sky-500/25 font-bold text-sky-200"
                            : "bg-sky-50 font-bold text-sky-900"
                          : isDark
                            ? "hover:bg-slate-800"
                            : "hover:bg-slate-100"
                      }`}
                    >
                      {opt.name}
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

export function PpdbOnlineForm({
  slug,
  schoolName,
  initialJenjang = "Paket C",
  isDark = false,
  accentButtonStyle,
  onCancel,
  onSubmitted,
}: PpdbOnlineFormProps) {
  // Bagian A: Data Calon Peserta Didik / Warga Belajar
  const [namaLengkap, setNamaLengkap] = useState("");
  const [namaPanggilan, setNamaPanggilan] = useState("");
  const [nik, setNik] = useState("");
  const [nisn, setNisn] = useState("");
  const [tempatLahir, setTempatLahir] = useState("");
  const [tanggalLahir, setTanggalLahir] = useState(""); // DD-MM-YYYY
  const [jenisKelamin, setJenisKelamin] = useState<"Laki-laki" | "Perempuan" | "">("");
  const [jenjang, setJenjang] = useState(
    ["Paket A", "Paket B", "Paket C"].includes(initialJenjang) ? initialJenjang : "Paket C",
  );

  // Bagian B: Data Orang Tua / Wali
  const [namaAyah, setNamaAyah] = useState("");
  const [namaIbu, setNamaIbu] = useState("");
  const [noWhatsapp, setNoWhatsapp] = useState("");

  // Bagian C: Alamat Domisili (38 Provinsi Kemendagri)
  const [provinces, setProvinces] = useState<RegionOption[]>([]);
  const [regencies, setRegencies] = useState<RegionOption[]>([]);
  const [districts, setDistricts] = useState<RegionOption[]>([]);
  const [loadingProvinces, setLoadingProvinces] = useState(true);
  const [loadingRegencies, setLoadingRegencies] = useState(false);
  const [loadingDistricts, setLoadingDistricts] = useState(false);

  const [provinceId, setProvinceId] = useState("");
  const [provinceName, setProvinceName] = useState("");
  const [regencyId, setRegencyId] = useState("");
  const [regencyName, setRegencyName] = useState("");
  const [districtId, setDistrictId] = useState("");
  const [districtName, setDistrictName] = useState("");
  const [alamatDomisili, setAlamatDomisili] = useState("");

  // OCR KK state
  const kkInputRef = useRef<HTMLInputElement>(null);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrNotice, setOcrNotice] = useState("");
  const [ocrCandidates, setOcrCandidates] = useState<KkOcrCandidate[]>([]);
  const [activeCandidateIdx, setActiveCandidateIdx] = useState<number>(0);

  // Form submit state
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [successReceipt, setSuccessReceipt] = useState<PpdbSubmittedReceipt | null>(null);

  useEffect(() => {
    if (initialJenjang && ["Paket A", "Paket B", "Paket C"].includes(initialJenjang)) {
      setJenjang(initialJenjang);
    }
  }, [initialJenjang]);

  // Load 38 Provinsi Kemendagri
  useEffect(() => {
    const controller = new AbortController();
    setLoadingProvinces(true);
    fetchWithTimeout("/api/wilayah/provinces", { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) return;
        const body: unknown = await res.json();
        if (!controller.signal.aborted) setProvinces(parseRegionPayload(body));
      })
      .catch((failure: unknown) => {
        if (!isCallerAborted(failure, controller.signal)) setProvinces([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingProvinces(false);
      });
    return () => controller.abort();
  }, []);

  // Load Kabupaten/Kota when province changes
  useEffect(() => {
    if (!provinceId) {
      setRegencies([]);
      setDistricts([]);
      return;
    }
    const controller = new AbortController();
    setLoadingRegencies(true);
    fetchWithTimeout(`/api/wilayah/regencies?provinceId=${encodeURIComponent(provinceId)}`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) return;
        const body: unknown = await res.json();
        if (!controller.signal.aborted) setRegencies(parseRegionPayload(body));
      })
      .catch((failure: unknown) => {
        if (!isCallerAborted(failure, controller.signal)) setRegencies([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingRegencies(false);
      });
    return () => controller.abort();
  }, [provinceId]);

  // Load Kecamatan when regency changes
  useEffect(() => {
    if (!regencyId) {
      setDistricts([]);
      return;
    }
    const controller = new AbortController();
    setLoadingDistricts(true);
    fetchWithTimeout(`/api/wilayah/districts?regencyId=${encodeURIComponent(regencyId)}`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) return;
        const body: unknown = await res.json();
        if (!controller.signal.aborted) setDistricts(parseRegionPayload(body));
      })
      .catch((failure: unknown) => {
        if (!isCallerAborted(failure, controller.signal)) setDistricts([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingDistricts(false);
      });
    return () => controller.abort();
  }, [regencyId]);

  function applyCandidate(candidate: KkOcrCandidate, idx: number) {
    setActiveCandidateIdx(idx);
    if (candidate.nama_lengkap) setNamaLengkap(candidate.nama_lengkap);
    if (candidate.nama_panggilan) setNamaPanggilan(candidate.nama_panggilan);
    else if (candidate.nama_lengkap) setNamaPanggilan(candidate.nama_lengkap.split(/\s+/)[0] ?? "");
    if (candidate.nik) setNik(candidate.nik.replace(/\D/g, "").slice(0, 16));
    if (candidate.tempat_lahir) setTempatLahir(candidate.tempat_lahir);
    if (candidate.tanggal_lahir) setTanggalLahir(candidate.tanggal_lahir);
    if (candidate.jenis_kelamin === "Laki-laki" || candidate.jenis_kelamin === "Perempuan") {
      setJenisKelamin(candidate.jenis_kelamin);
    }
  }

  async function autoMatchRegionHierarchy(provText: string, kabText: string, kecText: string) {
    try {
      let provList = provinces;
      if (provList.length === 0) {
        const res = await fetchWithTimeout("/api/wilayah/provinces");
        if (res.ok) provList = parseRegionPayload(await res.json());
      }
      const matchedProv = findBestRegionMatch(provList, provText);
      if (!matchedProv) return;
      setProvinceId(matchedProv.id);
      setProvinceName(matchedProv.name);
      setRegencyId("");
      setRegencyName("");
      setDistrictId("");
      setDistrictName("");

      const regRes = await fetchWithTimeout(`/api/wilayah/regencies?provinceId=${encodeURIComponent(matchedProv.id)}`);
      if (!regRes.ok) return;
      const regList = parseRegionPayload(await regRes.json());
      setRegencies(regList);

      const matchedReg = findBestRegionMatch(regList, kabText);
      if (!matchedReg) return;
      setRegencyId(matchedReg.id);
      setRegencyName(matchedReg.name);

      const distRes = await fetchWithTimeout(`/api/wilayah/districts?regencyId=${encodeURIComponent(matchedReg.id)}`);
      if (!distRes.ok) return;
      const distList = parseRegionPayload(await distRes.json());
      setDistricts(distList);

      const matchedDist = findBestRegionMatch(distList, kecText);
      if (matchedDist) {
        setDistrictId(matchedDist.id);
        setDistrictName(matchedDist.name);
      }
    } catch {
      // Non-fatal: user can still choose region manually
    }
  }

  async function handleScanKkFile(file: File | undefined) {
    if (!file || ocrBusy) return;
    setOcrBusy(true);
    setError("");
    setOcrNotice("");
    try {
      const { base64, mimeType } = await compressImageFile(file, 1600, 0.85);
      const res = await fetchWithTimeout(
        "/api/public/ppdb/ocr-kk",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ imageBase64: base64, mimeType }),
        },
        45_000,
      );
      const body = (await res.json().catch(() => null)) as {
        success?: boolean;
        data?: KkOcrResponseData;
        error?: string;
      } | null;
      if (!res.ok || !body?.data) {
        throw new Error(body?.error || "Foto Kartu Keluarga belum dapat dibaca. Silakan coba foto ulang yang lebih terang.");
      }

      const data = body.data;
      if (data.nama_ayah) setNamaAyah(data.nama_ayah);
      if (data.nama_ibu) setNamaIbu(data.nama_ibu);
      if (data.alamat_domisili) setAlamatDomisili(cleanDomisiliClient(data.alamat_domisili));

      const candidates = Array.isArray(data.candidates) ? data.candidates : [];
      setOcrCandidates(candidates);
      if (candidates.length > 0) {
        applyCandidate(candidates[0], 0);
      }

      if (data.provinsi || data.kabupaten || data.kecamatan) {
        void autoMatchRegionHierarchy(data.provinsi, data.kabupaten, data.kecamatan);
      }

      setOcrNotice(
        candidates.length > 1
          ? `Scan KK berhasil! Terdeteksi ${candidates.length} kandidat anggota keluarga — pilih nama calon peserta didik di bawah lalu periksa kembali data sebelum mengirim.`
          : "Scan KK berhasil! Data formulir telah diisi otomatis. Silakan periksa kembali sebelum mengirim.",
      );
    } catch (failure) {
      setError(describeFetchError(failure, "Scan KK gagal diproses. Anda tetap dapat mengisi formulir secara manual."));
    } finally {
      setOcrBusy(false);
      if (kkInputRef.current) kkInputRef.current.value = "";
    }
  }

  function resetAllFields() {
    setNamaLengkap("");
    setNamaPanggilan("");
    setNik("");
    setNisn("");
    setTempatLahir("");
    setTanggalLahir("");
    setJenisKelamin("");
    setNamaAyah("");
    setNamaIbu("");
    setNoWhatsapp("");
    setProvinceId("");
    setProvinceName("");
    setRegencyId("");
    setRegencyName("");
    setDistrictId("");
    setDistrictName("");
    setAlamatDomisili("");
    setOcrCandidates([]);
    setOcrNotice("");
    setError("");
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");

    const cleanNik = nik.replace(/\D/g, "");
    const cleanNisn = nisn.replace(/\D/g, "");
    const cleanWa = noWhatsapp.replace(/\D/g, "");
    const isoDob = ddMmYyyyToIso(tanggalLahir);

    if (namaLengkap.trim().length < 2) {
      setError("Nama lengkap calon peserta didik wajib diisi.");
      return;
    }
    if (cleanNik.length !== 16) {
      setError("NIK wajib terdiri dari tepat 16 digit angka.");
      return;
    }
    if (tempatLahir.trim().length < 2) {
      setError("Tempat lahir wajib diisi.");
      return;
    }
    if (!isoDob) {
      setError("Tanggal lahir wajib diisi dengan format DD-MM-YYYY yang valid (contoh: 17-08-2008).");
      return;
    }
    if (!jenisKelamin) {
      setError("Jenis kelamin wajib dipilih.");
      return;
    }
    if (namaAyah.trim().length < 2 || namaIbu.trim().length < 2) {
      setError("Nama ayah kandung dan nama ibu kandung wajib diisi.");
      return;
    }
    if (cleanWa.length < 8) {
      setError("No. WhatsApp orang tua / wali wajib diisi (minimal 8 digit).");
      return;
    }
    if (!provinceId || !regencyId || !districtId) {
      setError("Provinsi, Kabupaten/Kota, dan Kecamatan domisili wajib dipilih.");
      return;
    }
    if (alamatDomisili.trim().length < 3) {
      setError("Alamat domisili lengkap wajib diisi.");
      return;
    }

    setBusy(true);
    try {
      const cleanedDomisili = cleanDomisiliClient(alamatDomisili.trim()) || alamatDomisili.trim();
      const response = await fetchWithTimeout(`/api/public/sekolah/${encodeURIComponent(slug)}/ppdb`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug,
          nama_lengkap: namaLengkap.trim(),
          nama_panggilan: namaPanggilan.trim(),
          nik: cleanNik,
          nisn: cleanNisn,
          tempat_lahir: tempatLahir.trim(),
          tanggal_lahir: isoDob,
          jenis_kelamin: jenisKelamin,
          jenjang,
          nama_ayah: namaAyah.trim(),
          nama_ibu: namaIbu.trim(),
          no_whatsapp: cleanWa,
          telepon: cleanWa,
          provinceId,
          provinceName,
          regencyId,
          regencyName,
          districtId,
          districtName,
          provinsi: provinceName,
          kabupaten: regencyName,
          kecamatan: districtName,
          alamat_domisili: cleanedDomisili,
        }),
      });
      const body = (await response.json().catch(() => null)) as {
        noDaftar?: string;
        message?: string;
        error?: string;
      } | null;
      if (!response.ok) {
        throw new Error(body?.error || "Pendaftaran PPDB belum dapat dikirim.");
      }

      const receipt: PpdbSubmittedReceipt = {
        noDaftar: body?.noDaftar || "",
        nama: namaLengkap.trim(),
        nik: cleanNik,
        nisn: cleanNisn,
        tempatLahir: tempatLahir.trim(),
        tanggalLahir: isoDob,
        jenisKelamin: jenisKelamin === "Perempuan" ? "P" : "L",
        jenjang,
        telepon: cleanWa,
        asalSekolah: `${districtName}, ${regencyName}`,
        alamatLengkap: `${cleanedDomisili}, Kec. ${districtName}, ${regencyName}, ${provinceName}`,
        namaAyah: namaAyah.trim(),
        namaIbu: namaIbu.trim(),
      };

      resetAllFields();
      setSuccessReceipt(receipt);
      onSubmitted?.(receipt);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (failure) {
      setError(describeFetchError(failure, "Pendaftaran PPDB belum dapat dikirim."));
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setBusy(false);
    }
  }

  const inputCls = `mt-1.5 block w-full rounded-xl border px-3.5 py-2.5 text-sm font-normal transition focus:outline-none focus:ring-2 focus:ring-sky-500/40 ${
    isDark
      ? "border-slate-700 bg-slate-950/75 text-slate-100 placeholder:text-slate-500"
      : "border-slate-300 bg-white text-slate-900 placeholder:text-slate-400"
  }`;
  const labelCls = `block text-xs font-bold ${isDark ? "text-slate-200" : "text-slate-800"}`;
  const sectionCardCls = `rounded-2xl border p-4 sm:p-5 ${
    isDark ? "border-slate-700/70 bg-slate-900/60" : "border-slate-200/90 bg-slate-50/50"
  }`;
  const isoDateValue = ddMmYyyyToIso(tanggalLahir);

  if (successReceipt && !onSubmitted) {
    return (
      <div className="space-y-4">
        <div
          role="status"
          className={`rounded-2xl border p-5 ${
            isDark
              ? "border-sky-400/40 bg-sky-950/40 text-sky-100"
              : "border-sky-200 bg-sky-50/90 text-sky-950"
          }`}
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 size={22} className="mt-0.5 shrink-0 text-sky-600" aria-hidden="true" />
            <div>
              <h2 className="text-base font-extrabold">Pendaftaran PPDB Berhasil Dikirim</h2>
              <p className="mt-1 text-xs leading-relaxed opacity-90">
                Data pendaftaran <strong>{successReceipt.nama}</strong> ({successReceipt.jenjang}) untuk{" "}
                <strong>{schoolName}</strong> telah tersimpan dan menunggu pemeriksaan admin sekolah.
              </p>
              {successReceipt.noDaftar && (
                <p className="mt-2 font-mono text-xs font-bold">
                  Kode Registrasi: {successReceipt.noDaftar}
                </p>
              )}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setSuccessReceipt(null)}
          className="master-primary px-5 py-2.5 text-xs"
        >
          Daftarkan Peserta Didik Lain
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header Formulir */}
      <div
        className={`flex items-start justify-between gap-3 border-b pb-4 ${
          isDark ? "border-slate-700/70" : "border-slate-200"
        }`}
      >
        <div className="flex items-center gap-3">
          <span
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
              isDark ? "bg-sky-500/20 text-sky-300" : "bg-sky-100 text-sky-800"
            }`}
          >
            <GraduationCap size={22} aria-hidden="true" />
          </span>
          <div>
            <h1 className={`text-lg font-extrabold tracking-tight sm:text-xl ${isDark ? "text-white" : "text-slate-900"}`}>
              Formulir PPDB Online
            </h1>
            <p className={`text-xs ${isDark ? "text-slate-400" : "text-slate-600"}`}>
              Penerimaan Peserta Didik Baru (Sistem Terintegrasi) · {schoolName}
            </p>
          </div>
        </div>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            aria-label="Tutup formulir PPDB"
            className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition cursor-pointer ${
              isDark ? "text-slate-400 hover:bg-slate-800 hover:text-white" : "text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            <X size={18} />
          </button>
        )}
      </div>

      {/* Alert Error */}
      {error && (
        <div
          role="alert"
          className={`flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-xs font-semibold ${
            isDark
              ? "border-rose-500/40 bg-rose-950/60 text-rose-200"
              : "border-rose-200 bg-rose-50 text-rose-800"
          }`}
        >
          <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Panel Prominent: Opsi Scan KK (AI OCR) */}
      <div
        className={`rounded-2xl border p-4 sm:p-5 ${
          isDark
            ? "border-sky-400/35 bg-sky-950/35 text-sky-100"
            : "border-indigo-200/90 bg-gradient-to-br from-sky-50/90 via-indigo-50/70 to-white text-slate-900"
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles size={16} className={isDark ? "text-sky-300" : "text-indigo-600"} aria-hidden="true" />
              <h2 className="text-sm font-extrabold">Opsi Scan KK (Isi Form Otomatis)</h2>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider ${
                  isDark ? "bg-sky-500/25 text-sky-200" : "bg-indigo-600 text-white"
                }`}
              >
                AI OCR
              </span>
            </div>
            <p className={`mt-1 text-xs leading-relaxed ${isDark ? "text-slate-300" : "text-slate-600"}`}>
              Foto atau unggah <strong>Kartu Keluarga (KK)</strong> agar NIK, nama, tempat/tanggal lahir, nama orang tua,
              serta alamat domisili otomatis terisi. Foto dikompres otomatis di perangkat Anda.
            </p>
          </div>
          <div className="shrink-0">
            <input
              ref={kkInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => void handleScanKkFile(e.target.files?.[0])}
            />
            <button
              type="button"
              disabled={ocrBusy || busy}
              onClick={() => kkInputRef.current?.click()}
              style={accentButtonStyle}
              className={`${
                accentButtonStyle ? "inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold shadow-sm transition hover:brightness-110" : "master-primary inline-flex items-center gap-2 px-4 py-2.5 text-xs"
              } disabled:opacity-50 cursor-pointer`}
            >
              {ocrBusy ? (
                <>
                  <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                  Membaca Kartu Keluarga...
                </>
              ) : (
                <>
                  <Camera size={15} aria-hidden="true" />
                  Foto / Unggah Kartu Keluarga
                </>
              )}
            </button>
          </div>
        </div>

        {ocrNotice && (
          <div
            role="status"
            className={`mt-3 flex items-start gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${
              isDark
                ? "border-sky-400/35 bg-slate-900/70 text-sky-200"
                : "border-indigo-200 bg-white/90 text-indigo-900"
            }`}
          >
            <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-sky-600" aria-hidden="true" />
            <span>{ocrNotice}</span>
          </div>
        )}

        {ocrCandidates.length > 1 && (
          <div className="mt-3 space-y-1.5">
            <p className={`text-[11px] font-extrabold uppercase tracking-wider ${isDark ? "text-sky-200" : "text-indigo-800"}`}>
              Pilih Anggota KK yang Didaftarkan:
            </p>
            <div className="flex flex-wrap gap-2">
              {ocrCandidates.map((cand, idx) => {
                const selected = idx === activeCandidateIdx;
                return (
                  <button
                    key={`${cand.nik || cand.nama_lengkap}-${idx}`}
                    type="button"
                    onClick={() => applyCandidate(cand, idx)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                      selected
                        ? isDark
                          ? "border-sky-400 bg-sky-500 text-slate-950"
                          : "border-indigo-600 bg-indigo-600 text-white shadow-xs"
                        : isDark
                          ? "border-slate-700 bg-slate-900/80 text-slate-200 hover:border-sky-400"
                          : "border-indigo-200 bg-white text-indigo-900 hover:bg-indigo-50"
                    }`}
                  >
                    <span>{cand.nama_lengkap || `Kandidat ${idx + 1}`}</span>
                    {cand.hubungan_keluarga && (
                      <span className="text-[10px] opacity-80">({cand.hubungan_keluarga})</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Form 3 Bagian */}
      <form onSubmit={handleSubmit} className="space-y-5">
        {/* A. Data Calon Peserta Didik / Warga Belajar */}
        <div className={sectionCardCls}>
          <h3 className={`mb-4 flex items-center gap-2 text-sm font-extrabold ${isDark ? "text-white" : "text-slate-900"}`}>
            <User size={16} className={isDark ? "text-sky-400" : "text-indigo-600"} aria-hidden="true" />
            A. Data Calon Peserta Didik / Warga Belajar
          </h3>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <label className={labelCls}>
              Nama Lengkap <span className="text-rose-500">*</span>
              <input
                type="text"
                required
                minLength={2}
                maxLength={200}
                value={namaLengkap}
                onChange={(e) => setNamaLengkap(e.target.value)}
                placeholder="Sesuai Akta Kelahiran / Kartu Keluarga"
                className={inputCls}
              />
            </label>

            <label className={labelCls}>
              Nama Panggilan
              <input
                type="text"
                maxLength={100}
                value={namaPanggilan}
                onChange={(e) => setNamaPanggilan(e.target.value)}
                placeholder="Opsional"
                className={inputCls}
              />
            </label>

            <label className={labelCls}>
              NIK (16 Digit) <span className="text-rose-500">*</span>
              <input
                type="text"
                inputMode="numeric"
                required
                maxLength={16}
                value={nik}
                onChange={(e) => setNik(e.target.value.replace(/\D/g, "").slice(0, 16))}
                placeholder="16 digit angka pada Kartu Keluarga"
                className={`${inputCls} font-mono`}
              />
            </label>

            <label className={labelCls}>
              NISN (Jika Ada)
              <input
                type="text"
                inputMode="numeric"
                maxLength={12}
                value={nisn}
                onChange={(e) => setNisn(e.target.value.replace(/\D/g, "").slice(0, 12))}
                placeholder="10 digit angka (opsional)"
                className={`${inputCls} font-mono`}
              />
            </label>

            <label className={labelCls}>
              Tempat Lahir <span className="text-rose-500">*</span>
              <input
                type="text"
                required
                minLength={2}
                maxLength={150}
                value={tempatLahir}
                onChange={(e) => setTempatLahir(e.target.value)}
                placeholder="Contoh: Kuningan"
                className={inputCls}
              />
            </label>

            <div className={labelCls}>
              <span>
                Tanggal Lahir <span className="text-rose-500">*</span>
              </span>
              <div className="mt-1.5 flex items-center gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  maxLength={10}
                  value={tanggalLahir}
                  onChange={(e) => setTanggalLahir(formatDdMmYyyyInput(e.target.value))}
                  placeholder="DD-MM-YYYY (mis. 17-08-2008)"
                  className={`block w-full rounded-xl border px-3.5 py-2.5 font-mono text-sm font-normal transition focus:outline-none focus:ring-2 focus:ring-sky-500/40 ${
                    isDark
                      ? "border-slate-700 bg-slate-950/75 text-slate-100 placeholder:text-slate-500"
                      : "border-slate-300 bg-white text-slate-900 placeholder:text-slate-400"
                  }`}
                />
                <label
                  title="Pilih dari kalender"
                  className={`relative flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border transition ${
                    isDark
                      ? "border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800"
                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <Calendar size={16} aria-hidden="true" />
                  <input
                    type="date"
                    aria-label="Pilih tanggal lahir dari kalender"
                    value={isoDateValue}
                    onChange={(e) => {
                      const formatted = isoToDdMmYyyy(e.target.value);
                      if (formatted) setTanggalLahir(formatted);
                    }}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  />
                </label>
              </div>
            </div>

            <label className={labelCls}>
              Jenis Kelamin <span className="text-rose-500">*</span>
              <select
                required
                value={jenisKelamin}
                onChange={(e) => setJenisKelamin(e.target.value as "Laki-laki" | "Perempuan" | "")}
                className={inputCls}
              >
                <option value="">Pilih jenis kelamin</option>
                <option value="Laki-laki">Laki-laki</option>
                <option value="Perempuan">Perempuan</option>
              </select>
            </label>

            <label className={labelCls}>
              Program / Jenjang Kesetaraan <span className="text-rose-500">*</span>
              <select
                required
                value={jenjang}
                onChange={(e) => setJenjang(e.target.value)}
                className={inputCls}
              >
                <option value="Paket A">Paket A (Setara SD)</option>
                <option value="Paket B">Paket B (Setara SMP)</option>
                <option value="Paket C">Paket C (Setara SMA)</option>
              </select>
            </label>
          </div>
        </div>

        {/* B. Data Orang Tua / Wali */}
        <div className={sectionCardCls}>
          <h3 className={`mb-4 flex items-center gap-2 text-sm font-extrabold ${isDark ? "text-white" : "text-slate-900"}`}>
            <Users size={16} className={isDark ? "text-sky-400" : "text-indigo-600"} aria-hidden="true" />
            B. Data Orang Tua / Wali
          </h3>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <label className={labelCls}>
              Nama Ayah Kandung <span className="text-rose-500">*</span>
              <input
                type="text"
                required
                minLength={2}
                maxLength={200}
                value={namaAyah}
                onChange={(e) => setNamaAyah(e.target.value)}
                placeholder="Nama lengkap ayah kandung"
                className={inputCls}
              />
            </label>

            <label className={labelCls}>
              Nama Ibu Kandung <span className="text-rose-500">*</span>
              <input
                type="text"
                required
                minLength={2}
                maxLength={200}
                value={namaIbu}
                onChange={(e) => setNamaIbu(e.target.value)}
                placeholder="Nama lengkap ibu kandung"
                className={inputCls}
              />
            </label>

            <label className={`${labelCls} md:col-span-2`}>
              No. WhatsApp Orang Tua / Wali <span className="text-rose-500">*</span>
              <input
                type="tel"
                inputMode="numeric"
                required
                minLength={8}
                maxLength={20}
                value={noWhatsapp}
                onChange={(e) => setNoWhatsapp(e.target.value.replace(/\D/g, "").slice(0, 20))}
                placeholder="Contoh: 081234567890"
                className={`${inputCls} font-mono`}
              />
            </label>
          </div>
        </div>

        {/* C. Alamat Domisili (38 Provinsi Kemendagri) */}
        <div className={sectionCardCls}>
          <h3 className={`mb-4 flex items-center gap-2 text-sm font-extrabold ${isDark ? "text-white" : "text-slate-900"}`}>
            <MapPin size={16} className={isDark ? "text-sky-400" : "text-indigo-600"} aria-hidden="true" />
            C. Alamat Domisili (38 Provinsi Kemendagri)
          </h3>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <SearchableRegionSelect
              label="Provinsi"
              valueId={provinceId}
              valueName={provinceName}
              options={provinces}
              loading={loadingProvinces}
              placeholder="Pilih Provinsi"
              isDark={isDark}
              onSelect={(opt) => {
                setProvinceId(opt?.id ?? "");
                setProvinceName(opt?.name ?? "");
                setRegencyId("");
                setRegencyName("");
                setDistrictId("");
                setDistrictName("");
              }}
            />

            <SearchableRegionSelect
              label="Kabupaten / Kota"
              valueId={regencyId}
              valueName={regencyName}
              options={regencies}
              disabled={!provinceId}
              loading={loadingRegencies}
              placeholder={!provinceId ? "Pilih provinsi dulu" : "Pilih Kabupaten/Kota"}
              isDark={isDark}
              onSelect={(opt) => {
                setRegencyId(opt?.id ?? "");
                setRegencyName(opt?.name ?? "");
                setDistrictId("");
                setDistrictName("");
              }}
            />

            <SearchableRegionSelect
              label="Kecamatan"
              valueId={districtId}
              valueName={districtName}
              options={districts}
              disabled={!regencyId}
              loading={loadingDistricts}
              placeholder={!regencyId ? "Pilih kab/kota dulu" : "Pilih Kecamatan"}
              isDark={isDark}
              onSelect={(opt) => {
                setDistrictId(opt?.id ?? "");
                setDistrictName(opt?.name ?? "");
              }}
            />

            <label className={`${labelCls} md:col-span-3`}>
              Alamat Domisili Lengkap <span className="text-rose-500">*</span>
              <textarea
                rows={3}
                required
                minLength={3}
                maxLength={400}
                value={alamatDomisili}
                onChange={(e) => setAlamatDomisili(e.target.value)}
                placeholder="Jl. Ki Hajar Dewantara No. 10, RT 02 RW 01"
                className={inputCls}
              />
            </label>
          </div>
        </div>

        {/* Tombol Aksi */}
        <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
          {onCancel && (
            <button
              type="button"
              disabled={busy}
              onClick={onCancel}
              className={`rounded-xl border px-5 py-2.5 text-sm font-bold transition disabled:opacity-50 cursor-pointer ${
                isDark
                  ? "border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              Batal
            </button>
          )}
          <button
            type="submit"
            disabled={busy}
            style={accentButtonStyle}
            className={`${
              accentButtonStyle
                ? "inline-flex items-center justify-center gap-2 rounded-xl px-6 py-2.5 text-sm font-extrabold shadow-md transition hover:brightness-110"
                : "master-primary inline-flex items-center justify-center gap-2 px-6 py-2.5 text-sm"
            } disabled:opacity-50 cursor-pointer`}
          >
            {busy ? (
              <>
                <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                Mengirim...
              </>
            ) : (
              "Kirim Formulir"
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
