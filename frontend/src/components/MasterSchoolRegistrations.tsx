import { useEffect, useState } from "react";
import { Plus, Tag, Trash2 } from "lucide-react";
import { TableSkeleton } from "./DashboardUI";
import { getCached, invalidateCache, setCached } from "./schoolCache";
import { describeFetchError, fetchWithTimeout, isCallerAborted } from "./fetchWithTimeout";

type PromoCodeEntry = {
  code: string;
  type: "DISCOUNT_MONTHS" | "AFFILIATE";
  label: string;
  partnerName: string | null;
  discountMonths: number;
  active: boolean;
  maxUses: number | null;
  usedCount: number;
  expiresAt: string | null;
};

type Registration = {
  id: string;
  namaSekolah: string;
  npsn: string | null;
  wilayah: string | null;
  namaKontak: string;
  emailKontak: string;
  teleponKontak: string;
  status: "MENUNGGU" | "DISETUJUI" | "DITOLAK";
  paket?: string | null;
  catatanTinjauan: string | null;
  sekolahId: string | null;
};
type RegistrationPage = { pendaftaran: Registration[]; page: number; hasNext: boolean };

function isRegistrationPage(data: unknown): data is RegistrationPage {
  if (typeof data !== "object" || data === null || !("pendaftaran" in data) || !Array.isArray(data.pendaftaran) || !("page" in data) || typeof data.page !== "number" || !("hasNext" in data) || typeof data.hasNext !== "boolean") return false;
  return data.pendaftaran.every((item: unknown) => {
    if (typeof item !== "object" || item === null) return false;
    const row = item as Record<string, unknown>;
    return typeof row.id === "string" && typeof row.namaSekolah === "string" && (row.npsn === null || typeof row.npsn === "string") && (row.wilayah === null || typeof row.wilayah === "string") &&
      typeof row.namaKontak === "string" && typeof row.emailKontak === "string" && typeof row.teleponKontak === "string" &&
      (row.status === "MENUNGGU" || row.status === "DISETUJUI" || row.status === "DITOLAK") &&
      (row.paket === undefined || row.paket === null || typeof row.paket === "string") &&
      (row.catatanTinjauan === null || typeof row.catatanTinjauan === "string") &&
      (row.sekolahId === null || typeof row.sekolahId === "string");
  });
}

export function MasterSchoolRegistrations() {
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);
  const endpoint = `/api/master/pendaftaran-sekolah?page=${page}`;
  const [result, setResult] = useState<RegistrationPage | null>(() => getCached<RegistrationPage>(endpoint));
  const [error, setError] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [promoCodes, setPromoCodes] = useState<PromoCodeEntry[]>([]);
  const [promoOpen, setPromoOpen] = useState(false);
  const [promoBusy, setPromoBusy] = useState(false);
  const [promoMsg, setPromoMsg] = useState("");
  const [newPromo, setNewPromo] = useState({
    code: "",
    type: "DISCOUNT_MONTHS" as "DISCOUNT_MONTHS" | "AFFILIATE",
    label: "",
    partnerName: "",
    discountMonths: "1",
    maxUses: "",
    expiresAt: "",
  });

  useEffect(() => {
    const controller = new AbortController();
    fetchWithTimeout("/api/master/promo-codes", { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) return;
        const body = (await res.json()) as { promoCodes?: PromoCodeEntry[] };
        if (Array.isArray(body.promoCodes)) setPromoCodes(body.promoCodes);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  async function handleCreatePromo(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPromoBusy(true);
    setPromoMsg("");
    try {
      const res = await fetchWithTimeout("/api/master/promo-codes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: newPromo.code,
          type: newPromo.type,
          label: newPromo.label || undefined,
          partnerName: newPromo.partnerName || undefined,
          discountMonths: newPromo.type === "DISCOUNT_MONTHS" ? Number(newPromo.discountMonths) || 1 : 0,
          maxUses: newPromo.maxUses.trim() ? Number(newPromo.maxUses) : null,
          expiresAt: newPromo.expiresAt.trim() || null,
        }),
      });
      const body = (await res.json().catch(() => null)) as { promoCodes?: PromoCodeEntry[]; error?: string } | null;
      if (!res.ok) throw new Error(body?.error || "Gagal menambah kode promo.");
      if (Array.isArray(body?.promoCodes)) setPromoCodes(body.promoCodes);
      setNewPromo({ code: "", type: "DISCOUNT_MONTHS", label: "", partnerName: "", discountMonths: "1", maxUses: "", expiresAt: "" });
      setPromoMsg("Kode promo berhasil ditambahkan.");
    } catch (err) {
      setPromoMsg(describeFetchError(err, "Gagal menambah kode promo."));
    } finally {
      setPromoBusy(false);
    }
  }

  async function togglePromo(item: PromoCodeEntry) {
    setPromoBusy(true);
    setPromoMsg("");
    try {
      const res = await fetchWithTimeout(`/api/master/promo-codes/${encodeURIComponent(item.code)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: !item.active }),
      });
      const body = (await res.json().catch(() => null)) as { promoCodes?: PromoCodeEntry[]; error?: string } | null;
      if (!res.ok) throw new Error(body?.error || "Gagal mengubah status kode promo.");
      if (Array.isArray(body?.promoCodes)) setPromoCodes(body.promoCodes);
    } catch (err) {
      setPromoMsg(describeFetchError(err, "Gagal mengubah status kode promo."));
    } finally {
      setPromoBusy(false);
    }
  }

  async function deletePromo(code: string) {
    if (!window.confirm(`Hapus kode promo ${code}?`)) return;
    setPromoBusy(true);
    setPromoMsg("");
    try {
      const res = await fetchWithTimeout(`/api/master/promo-codes/${encodeURIComponent(code)}`, { method: "DELETE" });
      const body = (await res.json().catch(() => null)) as { promoCodes?: PromoCodeEntry[]; error?: string } | null;
      if (!res.ok) throw new Error(body?.error || "Gagal menghapus kode promo.");
      if (Array.isArray(body?.promoCodes)) setPromoCodes(body.promoCodes);
    } catch (err) {
      setPromoMsg(describeFetchError(err, "Gagal menghapus kode promo."));
    } finally {
      setPromoBusy(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    const cached = getCached<RegistrationPage>(endpoint);
    if (cached) {
      setResult(cached);
    } else {
      setResult(null);
    }
    setError("");
    fetchWithTimeout(endpoint, { signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw new Error(response.status === 401 ? "Sesi berakhir. Silakan masuk kembali." : "Daftar pendaftaran tidak tersedia. Coba lagi nanti.");
      const data: unknown = await response.json();
      if (!isRegistrationPage(data) || data.page !== page) throw new Error("Respons daftar pendaftaran tidak valid.");
      setCached(endpoint, data);
      setResult(data);
    }).catch((failure: unknown) => {
      if (!isCallerAborted(failure, controller.signal) && !cached) {
        setError(describeFetchError(failure, "Daftar pendaftaran tidak tersedia."));
      }
    });
    return () => controller.abort();
  }, [endpoint, page, refreshKey]);

  async function deleteRegistration(item: Registration) {
    const warning = item.sekolahId
      ? "Sekolah dan semua akun adminnya di LMS juga akan dihapus permanen. Sekolah yang memiliki data terkait tidak dapat dihapus. Data di Rasyatech Admin tidak ikut dihapus."
      : "Pendaftaran akan dihapus permanen dari LMS. Data di Rasyatech Admin tidak ikut dihapus.";
    if (!window.confirm(`Hapus pendaftaran ${item.namaSekolah} (NPSN ${item.npsn || "belum diisi"})? ${warning}`)) return;
    setDeletingId(item.id);
    setDeleteError("");
    try {
      const response = await fetchWithTimeout(`/api/master/pendaftaran-sekolah/${encodeURIComponent(item.id)}`, { method: "DELETE" });
      if (!response.ok) {
        throw new Error(response.status === 401 ? "Sesi berakhir. Silakan masuk kembali." : response.status === 404 ? "Pendaftaran tidak ditemukan. Muat ulang daftar." : response.status === 409 ? "Sekolah memiliki data terkait dan tidak dapat dihapus melalui menu ini." : "Pendaftaran belum dapat dihapus. Coba lagi nanti.");
      }
      invalidateCache(["/api/master/pendaftaran-sekolah", "/api/master/sekolah", "/api/master/overview"]);
      if (result?.pendaftaran.length === 1 && page > 1) setPage((value) => value - 1);
      else setRefreshKey((value) => value + 1);
    } catch (failure) {
      setDeleteError(describeFetchError(failure, "Pendaftaran belum dapat dihapus."));
    } finally {
      setDeletingId(null);
    }
  }

  return <section className="master-section p-6 text-slate-900">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="text-lg font-bold">Pendaftaran sekolah</h2>
        <p className="mt-1 text-sm leading-6 text-slate-600">Pendaftaran diteruskan ke Rasyatech Admin. Verifikasi dan aktivasi dilakukan di sana; status di LMS berubah setelah provisioning berhasil.</p>
      </div>
      <button
        type="button"
        onClick={() => setPromoOpen((v) => !v)}
        className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-bold text-indigo-800 hover:bg-indigo-100 cursor-pointer"
      >
        <Tag size={14} />
        {promoOpen ? "Tutup Kode Promo" : `Kelola Kode Promo (${promoCodes.length})`}
      </button>
    </div>

    {promoOpen && (
      <div className="mt-4 rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-indigo-950">Kode Promo &amp; Afiliasi Pendaftaran</h3>
            <p className="text-xs text-slate-600">Berlaku di halaman /daftar untuk semua paket berbayar (Basic, Reguler, Pro), tidak muncul di Coba Gratis.</p>
          </div>
        </div>

        <form onSubmit={handleCreatePromo} className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          <input
            required
            placeholder="Kode (mis. KUNINGAN10 / FKPKBM-LPG)"
            value={newPromo.code}
            onChange={(e) => setNewPromo((p) => ({ ...p, code: e.target.value.toUpperCase().replace(/\s+/g, "") }))}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold uppercase"
          />
          <select
            value={newPromo.type}
            onChange={(e) => setNewPromo((p) => ({ ...p, type: e.target.value as "DISCOUNT_MONTHS" | "AFFILIATE" }))}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold"
          >
            <option value="DISCOUNT_MONTHS">Diskon 1 Bulan (Bayar 10 Bln, Aktif 12 Bln)</option>
            <option value="AFFILIATE">Kode Afiliasi Mitra (Bayar 11 Bln, Komisi 1 Bln)</option>
          </select>
          <input
            placeholder="Wilayah / Nama Mitra (opsional)"
            value={newPromo.partnerName}
            onChange={(e) => setNewPromo((p) => ({ ...p, partnerName: e.target.value }))}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
          />
          <input
            placeholder="Keterangan singkat (opsional)"
            value={newPromo.label}
            onChange={(e) => setNewPromo((p) => ({ ...p, label: e.target.value }))}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:col-span-2"
          />
          <div className="flex gap-2">
            <input
              type="number"
              min={1}
              placeholder="Kuota (opsional)"
              value={newPromo.maxUses}
              onChange={(e) => setNewPromo((p) => ({ ...p, maxUses: e.target.value }))}
              className="w-28 rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs"
            />
            <button
              type="submit"
              disabled={promoBusy || !newPromo.code.trim()}
              className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-indigo-700 px-3 py-2 text-xs font-bold text-white hover:bg-indigo-800 disabled:opacity-60 cursor-pointer"
            >
              <Plus size={13} /> Tambah
            </button>
          </div>
        </form>

        {promoMsg && <p className="text-xs font-semibold text-indigo-800">{promoMsg}</p>}

        <div className="space-y-2">
          {promoCodes.map((p) => (
            <div key={p.code} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-extrabold text-indigo-900">{p.code}</span>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${p.active ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-600"}`}>
                    {p.active ? "Aktif" : "Nonaktif"}
                  </span>
                  <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-800">
                    {p.type === "AFFILIATE" ? "Afiliasi Mitra" : `Diskon ${p.discountMonths} Bulan`}
                  </span>
                  <span className="text-slate-500">
                    Terpakai: {p.usedCount}{p.maxUses ? `/${p.maxUses}` : ""}
                  </span>
                </div>
                <p className="mt-0.5 text-slate-600">
                  {p.label}{p.partnerName ? ` · ${p.partnerName}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={promoBusy}
                  onClick={() => void togglePromo(p)}
                  className="rounded-lg border border-slate-300 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  {p.active ? "Nonaktifkan" : "Aktifkan"}
                </button>
                <button
                  type="button"
                  disabled={promoBusy}
                  onClick={() => void deletePromo(p.code)}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-50 cursor-pointer"
                >
                  <Trash2 size={12} /> Hapus
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    )}
    {error && <p role="alert" className="mt-4 text-sm text-rose-700">{error}</p>}
    {deleteError && <p role="alert" className="mt-4 text-sm text-rose-700">{deleteError}</p>}
    {!result && !error && <TableSkeleton rows={4} columns={3} />}
    {result && <>
      {result.pendaftaran.length === 0 && <p className="mt-5 text-sm text-slate-600">Tidak ada pendaftaran pada halaman ini.</p>}
      <div className="mt-5 space-y-4">{result.pendaftaran.map((item) => <article key={item.id} className="master-record p-4">
        <div className="flex flex-wrap items-start justify-between gap-2"><h3 className="font-bold">{item.namaSekolah}</h3><div className="flex items-center gap-4"><span className="text-xs font-bold text-[#80643a]">{item.status === "MENUNGGU" ? "Menunggu" : item.status === "DISETUJUI" ? "Disetujui" : "Ditolak"}</span><button type="button" disabled={deletingId !== null} onClick={() => void deleteRegistration(item)} className="text-xs font-bold text-rose-700 disabled:text-slate-400">{deletingId === item.id ? "Menghapus..." : "Hapus"}</button></div></div>
        <p className="mt-2 text-sm text-slate-600">NPSN: {item.npsn || "Belum diisi"}</p>
        <p className="mt-1 text-sm text-slate-600">Wilayah: {item.wilayah || "Belum diisi"}</p>
        {item.paket && (
          <p className="mt-1 text-sm font-medium text-indigo-800">
            Paket: {item.paket}
            {item.paket === "Basic" ? " — Rp 1.650.000 / tahun" : item.paket === "Reguler" ? " — Rp 1.925.000 / tahun" : item.paket === "Pro" ? " — Rp 2.200.000 / tahun" : ""}
          </p>
        )}
        <p className="mt-1 break-all text-sm text-slate-600">ID pendaftaran: {item.id}</p>
        {item.sekolahId && <p className="mt-1 text-sm text-slate-600">Sekolah dan akun admin sudah dibuat.</p>}
        <p className="mt-1 break-words text-sm text-slate-600">Kontak: {item.namaKontak} · {item.emailKontak} · {item.teleponKontak}</p>
        {item.catatanTinjauan && <p className="mt-2 break-words text-sm text-slate-600">Catatan: {item.catatanTinjauan}</p>}
      </article>)}</div>
      <div className="mt-5 flex items-center gap-4 text-sm"><button type="button" disabled={page === 1} onClick={() => setPage((value) => value - 1)} className="font-bold text-[#80643a] disabled:text-slate-400">Sebelumnya</button><span>Halaman {page}</span><button type="button" disabled={!result.hasNext} onClick={() => setPage((value) => value + 1)} className="font-bold text-[#80643a] disabled:text-slate-400">Berikutnya</button></div>
    </>}
  </section>;
}
