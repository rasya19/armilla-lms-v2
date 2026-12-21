import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CheckCircle2, Landmark, ShieldCheck } from "lucide-react";
import { BrandLogo } from "./BrandLogo";
import { describeFetchError, fetchWithTimeout } from "./fetchWithTimeout";

type RegionItem = { id: string; name: string };

export function DinasRegistrationPage() {
  const [provinces, setProvinces] = useState<RegionItem[]>([]);
  const [regencies, setRegencies] = useState<RegionItem[]>([]);
  const [loadingProv, setLoadingProv] = useState(true);
  const [loadingReg, setLoadingReg] = useState(false);

  const [provinceId, setProvinceId] = useState("");
  const [provinceName, setProvinceName] = useState("");
  const [regencyId, setRegencyId] = useState("");
  const [regencyName, setRegencyName] = useState("");

  const [namaDinas, setNamaDinas] = useState("");
  const [namaPejabat, setNamaPejabat] = useState("");
  const [jabatan, setJabatan] = useState("Kepala Bidang PAUD & Dikmas");
  const [email, setEmail] = useState("");
  const [telepon, setTelepon] = useState("");
  const [nomorSuratTugas, setNomorSuratTugas] = useState("");
  const [catatan, setCatatan] = useState("");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState<{
    namaDinas: string;
    wilayahKabupaten: string;
    email: string;
  } | null>(null);

  useEffect(() => {
    setLoadingProv(true);
    fetchWithTimeout("/api/wilayah/provinces")
      .then(async (res) => {
        const body = (await res.json().catch(() => null)) as { data?: RegionItem[] } | null;
        setProvinces(Array.isArray(body?.data) ? body.data : []);
      })
      .catch(() => undefined)
      .finally(() => setLoadingProv(false));
  }, []);

  useEffect(() => {
    if (!provinceId) {
      setRegencies([]);
      setRegencyId("");
      setRegencyName("");
      return;
    }
    setLoadingReg(true);
    fetchWithTimeout(`/api/wilayah/regencies?provinceId=${encodeURIComponent(provinceId)}`)
      .then(async (res) => {
        const body = (await res.json().catch(() => null)) as { data?: RegionItem[] } | null;
        setRegencies(Array.isArray(body?.data) ? body.data : []);
      })
      .catch(() => undefined)
      .finally(() => setLoadingReg(false));
  }, [provinceId]);

  function handleSelectProvince(nextId: string) {
    setProvinceId(nextId);
    const found = provinces.find((p) => p.id === nextId);
    setProvinceName(found?.name ?? "");
    setRegencyId("");
    setRegencyName("");
  }

  function handleSelectRegency(nextId: string) {
    setRegencyId(nextId);
    const found = regencies.find((r) => r.id === nextId);
    const nextName = found?.name ?? "";
    setRegencyName(nextName);
    if (nextName && (!namaDinas.trim() || namaDinas.startsWith("Dinas Pendidikan "))) {
      setNamaDinas(`Dinas Pendidikan ${nextName}`);
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (!regencyName.trim()) {
      setError("Pilih Provinsi dan Kabupaten/Kota terlebih dahulu.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetchWithTimeout("/api/pendaftaran-dinas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          namaDinas: namaDinas.trim(),
          provinceId: provinceId || null,
          provinceName: provinceName || null,
          regencyId: regencyId || null,
          regencyName: regencyName.trim(),
          wilayahKabupaten: regencyName.trim(),
          namaPejabat: namaPejabat.trim(),
          jabatan: jabatan.trim(),
          email: email.trim().toLowerCase(),
          telepon: telepon.trim(),
          nomorSuratTugas: nomorSuratTugas.trim() || null,
          catatan: catatan.trim() || null,
        }),
      });
      const body = (await res.json().catch(() => null)) as { error?: string; message?: string } | null;
      if (!res.ok) {
        throw new Error(body?.error || "Pengajuan akun Dinas belum dapat dikirim.");
      }
      setSubmitted({
        namaDinas: namaDinas.trim(),
        wilayahKabupaten: regencyName.trim(),
        email: email.trim().toLowerCase(),
      });
    } catch (failure: unknown) {
      setError(describeFetchError(failure, "Gagal mengirim pengajuan akun Dinas."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main
      data-tenant-theme="ocean"
      className="dashboard-canvas glass-login-shell flex min-h-screen items-center justify-center px-4 py-10 text-slate-900 antialiased"
      style={{
        backgroundImage:
          "radial-gradient(rgba(37, 99, 235, 0.14) 1px, transparent 1px), linear-gradient(135deg, #eefaff 0%, #dceffa 52%, #edf5ff 100%)",
        backgroundSize: "22px 22px, 100% 100%",
      }}
    >
      <div className="w-full max-w-2xl rounded-3xl border border-white/95 bg-white/92 p-6 shadow-[0_24px_60px_rgba(37,99,235,0.14)] backdrop-blur-2xl sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <BrandLogo alt="Logo SIPUT PKBM" className="h-11 w-11 rounded-2xl" />
            <div>
              <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-blue-700">
                SIPUT PKBM · PORTAL DINAS PENDIDIKAN
              </p>
              <h1 className="text-xl font-extrabold tracking-tight text-slate-950 sm:text-2xl">
                Daftar Akun Dinas Pendidikan
              </h1>
            </div>
          </div>
          <Link
            to="/dinas/login"
            className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-extrabold text-blue-700 transition hover:bg-blue-100"
          >
            <Landmark size={14} /> Login Dinas
          </Link>
        </div>

        {submitted ? (
          <div className="mt-6 space-y-5 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-6 text-slate-900">
            <div className="flex items-start gap-3">
              <CheckCircle2 size={26} className="mt-0.5 shrink-0 text-emerald-600" />
              <div>
                <h2 className="text-lg font-extrabold text-emerald-950">Pengajuan Akun Dinas Diterima</h2>
                <p className="mt-1 text-sm leading-6 text-slate-700">
                  Pengajuan akun Kabid untuk <strong>{submitted.namaDinas}</strong> ({submitted.wilayahKabupaten}) dengan email{" "}
                  <strong>{submitted.email}</strong> telah tercatat dan sedang menunggu verifikasi Master Admin.
                </p>
                <p className="mt-2 text-xs leading-5 text-slate-600">
                  Setelah disetujui, kredensial login Kabid akan dikirimkan dan Anda dapat langsung masuk untuk memantau seluruh PKBM di kabupaten serta membagi wilayah tugas PIC Dapil per kecamatan.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                to="/dinas/login"
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-3 text-sm font-extrabold text-white shadow-md shadow-blue-600/25 transition hover:brightness-110"
              >
                Lanjut ke Login Dinas <ArrowRight size={16} />
              </Link>
              <Link
                to="/"
                className="rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50"
              >
                Kembali ke Beranda
              </Link>
            </div>
          </div>
        ) : (
          <>
            <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-blue-200/80 bg-blue-50/60 p-3.5 text-xs leading-5 text-slate-700">
              <ShieldCheck size={18} className="mt-0.5 shrink-0 text-blue-700" />
              <p>
                Pendaftaran ini diperuntukkan bagi <strong>Kabid / Admin Dinas Pendidikan Kabupaten/Kota</strong>. Setelah akun Kabid disetujui Master Admin, Kabid dapat memantau seluruh PKBM di kabupatennya dan membuat akun <strong>PIC Dapil</strong> terisolasi per kecamatan langsung dari Dashboard Dinas.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div className="grid gap-3.5 sm:grid-cols-2">
                <label className="block text-xs font-bold text-slate-900">
                  Provinsi (Data Kemendagri)
                  <select
                    required
                    value={provinceId}
                    disabled={loadingProv}
                    onChange={(e) => handleSelectProvince(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-950 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/25"
                  >
                    <option value="">{loadingProv ? "Memuat provinsi..." : "-- Pilih Provinsi --"}</option>
                    {provinces.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </label>

                <label className="block text-xs font-bold text-slate-900">
                  Kabupaten / Kota
                  <select
                    required
                    value={regencyId}
                    disabled={!provinceId || loadingReg}
                    onChange={(e) => handleSelectRegency(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-950 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/25 disabled:opacity-60"
                  >
                    <option value="">{loadingReg ? "Memuat kabupaten/kota..." : "-- Pilih Kabupaten/Kota --"}</option>
                    {regencies.map((r) => (
                      <option key={r.id} value={r.id}>{r.name}</option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block text-xs font-bold text-slate-900">
                Nama Instansi Dinas Pendidikan
                <input
                  required
                  minLength={3}
                  maxLength={200}
                  value={namaDinas}
                  onChange={(e) => setNamaDinas(e.target.value)}
                  placeholder="Contoh: Dinas Pendidikan dan Kebudayaan Kabupaten Kuningan"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-950 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/25"
                />
              </label>

              <div className="grid gap-3.5 sm:grid-cols-2">
                <label className="block text-xs font-bold text-slate-900">
                  Nama Kabid / Penanggung Jawab
                  <input
                    required
                    minLength={2}
                    maxLength={200}
                    value={namaPejabat}
                    onChange={(e) => setNamaPejabat(e.target.value)}
                    placeholder="Nama lengkap beserta gelar"
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-950 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/25"
                  />
                </label>

                <label className="block text-xs font-bold text-slate-900">
                  Jabatan
                  <input
                    required
                    maxLength={150}
                    value={jabatan}
                    onChange={(e) => setJabatan(e.target.value)}
                    placeholder="Contoh: Kepala Bidang PAUD & Dikmas"
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-950 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/25"
                  />
                </label>
              </div>

              <div className="grid gap-3.5 sm:grid-cols-2">
                <label className="block text-xs font-bold text-slate-900">
                  Email Resmi Dinas (untuk Login)
                  <input
                    required
                    type="email"
                    maxLength={254}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="kabid.pauddikmas@disdik.go.id"
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-950 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/25"
                  />
                </label>

                <label className="block text-xs font-bold text-slate-900">
                  Nomor WhatsApp Aktif
                  <input
                    required
                    type="tel"
                    minLength={8}
                    maxLength={40}
                    value={telepon}
                    onChange={(e) => setTelepon(e.target.value)}
                    placeholder="08xxxxxxxxxx"
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-950 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/25"
                  />
                </label>
              </div>

              <div className="grid gap-3.5 sm:grid-cols-2">
                <label className="block text-xs font-bold text-slate-900">
                  Nomor Surat Tugas / SK (Opsional)
                  <input
                    maxLength={120}
                    value={nomorSuratTugas}
                    onChange={(e) => setNomorSuratTugas(e.target.value)}
                    placeholder="Contoh: 800/123/Disdik/2026"
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-950 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/25"
                  />
                </label>

                <label className="block text-xs font-bold text-slate-900">
                  Catatan Tambahan (Opsional)
                  <input
                    maxLength={500}
                    value={catatan}
                    onChange={(e) => setCatatan(e.target.value)}
                    placeholder="Contoh: Jumlah dapil / keterangan kontak"
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-950 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/25"
                  />
                </label>
              </div>

              {error && (
                <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-800">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={busy}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 py-3 text-sm font-extrabold text-white shadow-md shadow-blue-600/25 transition hover:brightness-110 disabled:opacity-50"
              >
                {busy ? "Mengirim Pengajuan..." : "Kirim Pengajuan Akun Dinas"}
                {!busy && <ArrowRight size={16} />}
              </button>
            </form>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-4 text-xs font-bold">
              <span className="text-slate-600">
                Sudah punya akun Dinas?{" "}
                <Link to="/dinas/login" className="text-blue-700 underline hover:text-blue-900">
                  Masuk ke Portal Dinas
                </Link>
              </span>
              <Link to="/" className="text-slate-600 underline hover:text-slate-900">
                Kembali ke beranda
              </Link>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
