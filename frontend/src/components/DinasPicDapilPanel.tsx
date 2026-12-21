import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Check, MapPin, Pencil, Plus, RefreshCw, Shield, Trash2, UserCheck, Users, X } from "lucide-react";
import { describeFetchError, fetchWithTimeout, isCallerAborted } from "./fetchWithTimeout";

export type DinasPicAccount = {
  id: string;
  nama: string;
  email: string | null;
  wilayahKabupaten: string | null;
  aktif: boolean;
  level: "KABID" | "PIC_DAPIL";
  dapilNama: string | null;
  kecamatanList: string[];
  pkbmCount: number;
  createdAt: string;
};

type PicDapilListResponse = {
  wilayah: string;
  totalPkbmKabupaten: number;
  availableKecamatan: string[];
  accounts: DinasPicAccount[];
};

type RegionItem = { id: string; name: string };

function normalizeKecKey(value: string): string {
  return value.trim().toLowerCase().replace(/^(?:kecamatan|kec\.?)\s+/i, "").replace(/\s+/g, " ");
}

export function DinasPicDapilPanel({
  wilayahFilter,
  isSuperAdmin,
  onChanged,
}: {
  wilayahFilter: string;
  isSuperAdmin: boolean;
  onChanged?: () => void;
}) {
  const [data, setData] = useState<PicDapilListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [reloadTick, setReloadTick] = useState(0);

  // Create form state
  const [nama, setNama] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [dapilNama, setDapilNama] = useState("Dapil 1");
  const [selectedKecamatan, setSelectedKecamatan] = useState<string[]>([]);
  const [customKecInput, setCustomKecInput] = useState("");
  const [saving, setSaving] = useState(false);

  // Edit modal/inline state
  const [editing, setEditing] = useState<DinasPicAccount | null>(null);
  const [editNama, setEditNama] = useState("");
  const [editDapil, setEditDapil] = useState("");
  const [editKecamatan, setEditKecamatan] = useState<string[]>([]);
  const [editCustomKec, setEditCustomKec] = useState("");
  const [editPassword, setEditPassword] = useState("");
  const [editBusy, setEditBusy] = useState(false);

  // Kemendagri district loader (so any kabupaten in Indonesia can load official districts)
  const [showRegionLoader, setShowRegionLoader] = useState(false);
  const [provinces, setProvinces] = useState<RegionItem[]>([]);
  const [regencies, setRegencies] = useState<RegionItem[]>([]);
  const [selectedProvId, setSelectedProvId] = useState("");
  const [selectedRegId, setSelectedRegId] = useState("");
  const [extraDistricts, setExtraDistricts] = useState<string[]>([]);
  const [loadingRegions, setLoadingRegions] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    const qs = isSuperAdmin && wilayahFilter ? `?kabupaten=${encodeURIComponent(wilayahFilter)}` : "";
    fetchWithTimeout(`/api/dinas/pic-dapil${qs}`, { signal: controller.signal })
      .then(async (res) => {
        const body = (await res.json().catch(() => null)) as (PicDapilListResponse & { error?: string }) | null;
        if (!res.ok || !body) {
          throw new Error(body?.error || "Daftar PIC Dapil belum dapat dimuat.");
        }
        setData(body);
      })
      .catch((failure: unknown) => {
        if (isCallerAborted(failure)) return;
        setError(describeFetchError(failure, "Gagal memuat data PIC Dapil."));
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [isSuperAdmin, wilayahFilter, reloadTick]);

  useEffect(() => {
    if (!showRegionLoader || provinces.length > 0) return;
    setLoadingRegions(true);
    fetchWithTimeout("/api/wilayah/provinces")
      .then(async (res) => {
        const body = (await res.json().catch(() => null)) as { data?: RegionItem[] } | null;
        setProvinces(Array.isArray(body?.data) ? body.data : []);
      })
      .catch(() => undefined)
      .finally(() => setLoadingRegions(false));
  }, [showRegionLoader, provinces.length]);

  useEffect(() => {
    if (!selectedProvId) {
      setRegencies([]);
      setSelectedRegId("");
      return;
    }
    setLoadingRegions(true);
    fetchWithTimeout(`/api/wilayah/regencies?provinceId=${encodeURIComponent(selectedProvId)}`)
      .then(async (res) => {
        const body = (await res.json().catch(() => null)) as { data?: RegionItem[] } | null;
        setRegencies(Array.isArray(body?.data) ? body.data : []);
      })
      .catch(() => undefined)
      .finally(() => setLoadingRegions(false));
  }, [selectedProvId]);

  useEffect(() => {
    if (!selectedRegId) return;
    setLoadingRegions(true);
    fetchWithTimeout(`/api/wilayah/districts?regencyId=${encodeURIComponent(selectedRegId)}`)
      .then(async (res) => {
        const body = (await res.json().catch(() => null)) as { data?: RegionItem[] } | null;
        const names = Array.isArray(body?.data) ? body.data.map((d) => d.name) : [];
        if (names.length > 0) setExtraDistricts(names);
      })
      .catch(() => undefined)
      .finally(() => setLoadingRegions(false));
  }, [selectedRegId]);

  const allKecamatanOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const k of [...(data?.availableKecamatan ?? []), ...extraDistricts, ...selectedKecamatan, ...editKecamatan]) {
      const norm = normalizeKecKey(k);
      if (norm && !map.has(norm)) map.set(norm, k.trim());
    }
    return [...map.values()].sort((a, b) => a.localeCompare(b, "id"));
  }, [data?.availableKecamatan, extraDistricts, selectedKecamatan, editKecamatan]);

  const assignedMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const acc of data?.accounts ?? []) {
      if (acc.level !== "PIC_DAPIL" || !acc.aktif) continue;
      for (const kec of acc.kecamatanList) {
        map.set(normalizeKecKey(kec), acc.dapilNama || acc.nama);
      }
    }
    return map;
  }, [data?.accounts]);

  function toggleKec(list: string[], setList: (next: string[]) => void, kec: string) {
    const norm = normalizeKecKey(kec);
    if (list.some((item) => normalizeKecKey(item) === norm)) {
      setList(list.filter((item) => normalizeKecKey(item) !== norm));
    } else {
      setList([...list, kec]);
    }
  }

  function appendCustomKec(raw: string, list: string[], setList: (next: string[]) => void, clear: () => void) {
    const parts = raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    const next = [...list];
    for (const p of parts) {
      const norm = normalizeKecKey(p);
      if (norm && !next.some((existing) => normalizeKecKey(existing) === norm)) {
        next.push(p);
      }
    }
    setList(next);
    clear();
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError("");
    setToast("");
    if (selectedKecamatan.length === 0) {
      setError("Pilih minimal 1 kecamatan tugas untuk PIC Dapil.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetchWithTimeout("/api/dinas/pic-dapil", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nama: nama.trim(),
          email: email.trim(),
          password,
          level: "PIC_DAPIL",
          dapilNama: dapilNama.trim() || "Dapil",
          kecamatanList: selectedKecamatan,
          ...(isSuperAdmin && wilayahFilter ? { wilayahKabupaten: wilayahFilter } : {}),
        }),
      });
      const body = (await res.json().catch(() => null)) as { message?: string; error?: string } | null;
      if (!res.ok) throw new Error(body?.error || "Gagal membuat akun PIC Dapil.");
      setToast(body?.message || "Akun PIC Dapil berhasil dibuat.");
      setNama("");
      setEmail("");
      setPassword("");
      setSelectedKecamatan([]);
      setReloadTick((v) => v + 1);
      onChanged?.();
    } catch (failure: unknown) {
      setError(describeFetchError(failure, "Gagal membuat akun PIC Dapil."));
    } finally {
      setSaving(false);
    }
  }

  function startEdit(acc: DinasPicAccount) {
    setEditing(acc);
    setEditNama(acc.nama);
    setEditDapil(acc.dapilNama ?? "Dapil 1");
    setEditKecamatan(acc.kecamatanList);
    setEditCustomKec("");
    setEditPassword("");
    setError("");
    setToast("");
  }

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setEditBusy(true);
    setError("");
    setToast("");
    try {
      const res = await fetchWithTimeout(`/api/dinas/pic-dapil/${encodeURIComponent(editing.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nama: editNama.trim(),
          level: editing.level,
          dapilNama: editDapil.trim(),
          kecamatanList: editKecamatan,
          ...(editPassword ? { password: editPassword } : {}),
        }),
      });
      const body = (await res.json().catch(() => null)) as { message?: string; error?: string } | null;
      if (!res.ok) throw new Error(body?.error || "Gagal memperbarui pembagian wilayah PIC Dapil.");
      setToast(body?.message || "Pembagian wilayah PIC Dapil diperbarui.");
      setEditing(null);
      setReloadTick((v) => v + 1);
      onChanged?.();
    } catch (failure: unknown) {
      setError(describeFetchError(failure, "Gagal memperbarui PIC Dapil."));
    } finally {
      setEditBusy(false);
    }
  }

  async function toggleActive(acc: DinasPicAccount) {
    setError("");
    setToast("");
    try {
      const res = await fetchWithTimeout(`/api/dinas/pic-dapil/${encodeURIComponent(acc.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ aktif: !acc.aktif }),
      });
      const body = (await res.json().catch(() => null)) as { message?: string; error?: string } | null;
      if (!res.ok) throw new Error(body?.error || "Gagal mengubah status akun.");
      setToast(body?.message || "Status akun diperbarui.");
      setReloadTick((v) => v + 1);
    } catch (failure: unknown) {
      setError(describeFetchError(failure, "Gagal mengubah status akun."));
    }
  }

  async function handleDelete(acc: DinasPicAccount) {
    if (!window.confirm(`Hapus akun PIC "${acc.nama}" (${acc.email})?`)) return;
    setError("");
    setToast("");
    try {
      const res = await fetchWithTimeout(`/api/dinas/pic-dapil/${encodeURIComponent(acc.id)}`, {
        method: "DELETE",
      });
      const body = (await res.json().catch(() => null)) as { message?: string; error?: string } | null;
      if (!res.ok) throw new Error(body?.error || "Gagal menghapus akun PIC.");
      setToast(body?.message || "Akun PIC dihapus.");
      setReloadTick((v) => v + 1);
    } catch (failure: unknown) {
      setError(describeFetchError(failure, "Gagal menghapus akun PIC."));
    }
  }

  const picAccounts = (data?.accounts ?? []).filter((a) => a.level === "PIC_DAPIL");
  const kabidAccounts = (data?.accounts ?? []).filter((a) => a.level === "KABID");

  return (
    <div className="space-y-5">
      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-800">
          {error}
        </div>
      )}
      {toast && (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
          {toast}
        </div>
      )}

      {/* Ringkasan Isolasi Kabupaten */}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-white/95 bg-white/90 p-4 shadow-xs">
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">Wilayah Kabupaten/Kota</p>
          <p className="mt-1 text-base font-extrabold text-slate-950">{data?.wilayah || wilayahFilter || "Pilih Wilayah"}</p>
          <p className="mt-0.5 text-xs text-slate-600">Terisolasi khusus kabupaten ini</p>
        </div>
        <div className="rounded-2xl border border-white/95 bg-white/90 p-4 shadow-xs">
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">Total PKBM di Kabupaten</p>
          <p className="mt-1 text-2xl font-black text-blue-700">{data?.totalPkbmKabupaten ?? 0}</p>
          <p className="mt-0.5 text-xs text-slate-600">Kabid dapat memantau seluruh PKBM</p>
        </div>
        <div className="rounded-2xl border border-white/95 bg-white/90 p-4 shadow-xs">
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">Akun PIC Dapil</p>
          <p className="mt-1 text-2xl font-black text-indigo-700">{picAccounts.length}</p>
          <p className="mt-0.5 text-xs text-slate-600">Terisolasi per kecamatan / dapil tugas</p>
        </div>
      </div>

      {/* Form Tambah PIC Dapil */}
      <form onSubmit={handleCreate} className="rounded-2xl border border-white/95 bg-white/92 p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-950">
              <Plus size={18} className="text-blue-600" />
              Tambah Akun PIC Dapil &amp; Pembagian Kecamatan
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Setiap PIC hanya bisa melihat &amp; memverifikasi PKBM pada kecamatan yang ditugaskan di kabupaten ini.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowRegionLoader((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-100"
          >
            <MapPin size={14} />
            {showRegionLoader ? "Tutup Muat Kecamatan Kemendagri" : "Muat Kecamatan Kemendagri"}
          </button>
        </div>

        {showRegionLoader && (
          <div className="grid gap-3 rounded-xl border border-blue-200/80 bg-blue-50/50 p-3.5 sm:grid-cols-2">
            <label className="block text-xs font-bold text-slate-800">
              Pilih Provinsi (Kemendagri)
              <select
                value={selectedProvId}
                onChange={(e) => setSelectedProvId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900"
              >
                <option value="">-- Pilih Provinsi --</option>
                {provinces.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-bold text-slate-800">
              Pilih Kabupaten/Kota untuk Muat Daftar Kecamatan
              <select
                value={selectedRegId}
                disabled={!selectedProvId || loadingRegions}
                onChange={(e) => setSelectedRegId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 disabled:opacity-60"
              >
                <option value="">{loadingRegions ? "Memuat..." : "-- Pilih Kabupaten/Kota --"}</option>
                {regencies.map((r) => (
                  <option key={r.id} value={r.id}>{r.name}</option>
                ))}
              </select>
            </label>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block text-xs font-bold text-slate-800">
            Nama Petugas PIC
            <input
              required
              minLength={2}
              value={nama}
              onChange={(e) => setNama(e.target.value)}
              placeholder="Contoh: Budi Santoso (PIC Dapil 1)"
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            />
          </label>
          <label className="block text-xs font-bold text-slate-800">
            Email Login PIC
            <input
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="pic.dapil1@dinas.go.id"
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            />
          </label>
          <label className="block text-xs font-bold text-slate-800">
            Kata Sandi Awal
            <input
              required
              type="password"
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimal 6 karakter"
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            />
          </label>
          <label className="block text-xs font-bold text-slate-800">
            Label Dapil / Wilayah Tugas
            <input
              required
              value={dapilNama}
              onChange={(e) => setDapilNama(e.target.value)}
              placeholder="Contoh: Dapil 1"
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            />
          </label>
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-slate-800">
              Pilih Kecamatan Tugas ({selectedKecamatan.length} dipilih)
            </span>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={customKecInput}
                onChange={(e) => setCustomKecInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    appendCustomKec(customKecInput, selectedKecamatan, setSelectedKecamatan, () => setCustomKecInput(""));
                  }
                }}
                placeholder="Tambah kecamatan (pisahkan koma)..."
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900"
              />
              <button
                type="button"
                onClick={() => appendCustomKec(customKecInput, selectedKecamatan, setSelectedKecamatan, () => setCustomKecInput(""))}
                className="rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-bold text-white hover:bg-slate-700"
              >
                Tambah
              </button>
            </div>
          </div>

          {allKecamatanOptions.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3.5 py-3 text-xs text-slate-600">
              Belum ada daftar kecamatan terdeteksi otomatis. Klik <strong>Muat Kecamatan Kemendagri</strong> di atas atau ketik nama kecamatan dipisahkan koma (misal: <code>Ciawigebang, Cidahu, Luragung</code>).
            </p>
          ) : (
            <div className="flex max-h-44 flex-wrap gap-1.5 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
              {allKecamatanOptions.map((kec) => {
                const norm = normalizeKecKey(kec);
                const checked = selectedKecamatan.some((item) => normalizeKecKey(item) === norm);
                const owner = assignedMap.get(norm);
                return (
                  <button
                    key={norm}
                    type="button"
                    onClick={() => toggleKec(selectedKecamatan, setSelectedKecamatan, kec)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                      checked
                        ? "border-blue-600 bg-blue-600 text-white"
                        : owner
                          ? "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                          : "border-slate-300 bg-white text-slate-800 hover:border-blue-400"
                    }`}
                  >
                    {checked && <Check size={12} />}
                    <span>{kec}</span>
                    {!checked && owner && <span className="text-[10px] opacity-75">({owner})</span>}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-2.5 text-xs font-extrabold text-white shadow-sm hover:brightness-110 disabled:opacity-50"
          >
            <UserCheck size={15} />
            {saving ? "Menyimpan..." : "Simpan Akun PIC Dapil"}
          </button>
        </div>
      </form>

      {/* Daftar PIC Dapil & Kabid */}
      <div className="rounded-2xl border border-white/95 bg-white/92 p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-950">
            <Users size={17} className="text-indigo-600" />
            Daftar Akun PIC Dapil &amp; Kabid ({data?.wilayah || "-"})
          </h3>
          <button
            type="button"
            onClick={() => setReloadTick((v) => v + 1)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw size={13} /> Muat Ulang
          </button>
        </div>

        {loading ? (
          <p className="text-xs text-slate-500">Memuat daftar akun Dinas...</p>
        ) : (
          <div className="space-y-3">
            {kabidAccounts.map((acc) => (
              <div key={acc.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/50 p-3.5">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-blue-700 px-2.5 py-0.5 text-[10px] font-extrabold text-white">
                      <Shield size={11} /> KABID / ADMIN DINAS
                    </span>
                    <span className="text-sm font-extrabold text-slate-950">{acc.nama}</span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600">
                    {acc.email} · Akses penuh seluruh <strong>{acc.pkbmCount} PKBM</strong> di {acc.wilayahKabupaten}
                  </p>
                </div>
              </div>
            ))}

            {picAccounts.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-4 text-center text-xs text-slate-600">
                Belum ada akun PIC Dapil di kabupaten ini. Buat akun PIC Dapil pertama di form atas untuk membagi tugas verval per kecamatan.
              </p>
            ) : (
              picAccounts.map((acc) => (
                <div key={acc.id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-[10px] font-extrabold text-indigo-800">
                          {acc.dapilNama || "PIC DAPIL"}
                        </span>
                        <span className="text-sm font-extrabold text-slate-950">{acc.nama}</span>
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${acc.aktif ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-700"}`}>
                          {acc.aktif ? "Aktif" : "Nonaktif"}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-600">
                        {acc.email} · Cakupan saat ini: <strong>{acc.pkbmCount} PKBM</strong> ({acc.kecamatanList.length} kecamatan)
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => startEdit(acc)}
                        className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-100"
                      >
                        <Pencil size={12} /> Atur Kecamatan
                      </button>
                      <button
                        type="button"
                        onClick={() => void toggleActive(acc)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                      >
                        {acc.aktif ? "Nonaktifkan" : "Aktifkan"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(acc)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
                      >
                        <Trash2 size={12} /> Hapus
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {acc.kecamatanList.map((kec) => (
                      <span key={kec} className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                        <MapPin size={10} className="text-blue-600" /> {kec}
                      </span>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Modal Edit Pembagian Kecamatan PIC */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <form onSubmit={handleSaveEdit} className="w-full max-w-2xl rounded-2xl border border-white bg-white p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-950">Atur Wilayah PIC Dapil</h3>
                <p className="text-xs text-slate-600">{editing.email}</p>
              </div>
              <button type="button" onClick={() => setEditing(null)} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100">
                <X size={18} />
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <label className="block text-xs font-bold text-slate-800">
                Nama Petugas
                <input
                  required
                  value={editNama}
                  onChange={(e) => setEditNama(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </label>
              <label className="block text-xs font-bold text-slate-800">
                Nama Dapil
                <input
                  required
                  value={editDapil}
                  onChange={(e) => setEditDapil(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </label>
              <label className="block text-xs font-bold text-slate-800">
                Reset Password (opsional)
                <input
                  type="password"
                  minLength={6}
                  value={editPassword}
                  onChange={(e) => setEditPassword(e.target.value)}
                  placeholder="Kosongkan jika tetap"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </label>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-slate-800">
                  Kecamatan Tugas ({editKecamatan.length} dipilih)
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <select
                    aria-label="Pilih kecamatan dari daftar"
                    value=""
                    onChange={(e) => {
                      const picked = e.target.value;
                      if (picked && !editKecamatan.some((item) => normalizeKecKey(item) === normalizeKecKey(picked))) {
                        setEditKecamatan([...editKecamatan, picked]);
                      }
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800"
                  >
                    <option value="">+ Pilih dari dropdown ({allKecamatanOptions.length} kec)...</option>
                    {allKecamatanOptions.map((kec) => {
                      const already = editKecamatan.some((item) => normalizeKecKey(item) === normalizeKecKey(kec));
                      return (
                        <option key={kec} value={kec} disabled={already}>
                          {already ? `✓ ${kec}` : kec}
                        </option>
                      );
                    })}
                  </select>
                  <input
                    type="text"
                    value={editCustomKec}
                    onChange={(e) => setEditCustomKec(e.target.value)}
                    placeholder="Atau ketik kecamatan..."
                    className="w-36 rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => appendCustomKec(editCustomKec, editKecamatan, setEditKecamatan, () => setEditCustomKec(""))}
                    className="rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-bold text-white"
                  >
                    Tambah
                  </button>
                </div>
              </div>
              <div className="flex max-h-48 flex-wrap gap-1.5 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                {allKecamatanOptions.map((kec) => {
                  const norm = normalizeKecKey(kec);
                  const checked = editKecamatan.some((item) => normalizeKecKey(item) === norm);
                  return (
                    <button
                      key={norm}
                      type="button"
                      onClick={() => toggleKec(editKecamatan, setEditKecamatan, kec)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                        checked
                          ? "border-blue-600 bg-blue-600 text-white"
                          : "border-slate-300 bg-white text-slate-800 hover:border-blue-400"
                      }`}
                    >
                      {checked && <Check size={12} />}
                      <span>{kec}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={editBusy}
                className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {editBusy ? "Menyimpan..." : "Simpan Perubahan"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
