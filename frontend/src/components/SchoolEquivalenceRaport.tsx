import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Award,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Eye,
  FileText,
  Layers,
  Lock,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Unlock,
  UserCheck,
  X,
} from "lucide-react";
import { CardGridSkeleton, DashboardHero, EmptyState } from "./DashboardUI";
import { useGlassConfirm } from "./GlassConfirm";
import {
  RaportPreviewSheet,
  type RaportAttendanceCounts,
  type RaportAttendanceOverride,
  type RaportPaperSize,
  type RaportPreviewMapelRow,
  type RaportWatermarkMode,
  type RaportWorkflowStatus,
} from "./RaportPreviewSheet";
import { invalidateTranscriptCache, RaportLegerPanel } from "./RaportLegerTranscript";
import { SchoolModal } from "./SchoolModal";
import type { SchoolProfile } from "./schoolProfile";
import { useTenantTheme } from "./TenantThemeProvider";
import { describeFetchError, fetchWithTimeout, isCallerAborted } from "./fetchWithTimeout";
import {
  buildEkskulDescription,
  buildP5DimensionNarrative,
  buildP5ProcessNote,
  computeOverallP5Level,
  EKSKUL_PREDIKAT_OPTIONS,
  P5_DIMENSION_OPTIONS,
  P5_LEVEL_OPTIONS,
  parseRaportCompetencyNote,
  type P5AchievementLevel,
  type RaportScoreSource,
} from "../utils/raportNarrative";
import {
  detectDefaultPaketCTrack,
  detectKesetaraanProgram,
  filterItemsByKesetaraanTrack,
  savePaketCTrackPreference,
  type PaketCTrack,
} from "../utils/kesetaraanSubjects";
import { readRaportDate, writeRaportDate } from "../utils/raportDate";

// ==========================================
// SHARED TYPES
// ==========================================
type MapelOpt = { id: string; nama: string; kkm: number };
type KelasOpt = { id: string; nama: string; waliGuruId?: string | null };
type GuruOpt = { id: string; nama: string };
type TahunOpt = { id: string; nama: string; semester: string };

function panelClass(isDark: boolean) {
  return isDark
    ? "border border-slate-700/60 bg-slate-900/75 text-slate-100"
    : "border border-white/85 bg-white/92 text-slate-900 shadow-xs";
}

function inputClass(isDark: boolean) {
  return isDark
    ? "mt-1 w-full rounded-xl border border-slate-700 bg-slate-950/75 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-400"
    : "glass-input mt-1 w-full rounded-xl px-3.5 py-2.5 text-sm text-slate-900";
}

// ==========================================
// 1. MODUL KESETARAAN & SKK (BASIC+)
// ==========================================
type ModulKesetaraanRow = {
  id: string;
  mapelId: string | null;
  jenjang: "PAKET_A" | "PAKET_B" | "PAKET_C";
  tingkatan: string;
  kelompok: "UMUM" | "PEMBERDAYAAN" | "KETERAMPILAN";
  kodeModul: string;
  judulModul: string;
  skkTatapMuka: number;
  skkTutorial: number;
  skkMandiri: number;
  skkTotal: number;
  deskripsi: string | null;
};

const JENJANG_LABELS: Record<ModulKesetaraanRow["jenjang"], string> = {
  PAKET_A: "Paket A (Setara SD)",
  PAKET_B: "Paket B (Setara SMP)",
  PAKET_C: "Paket C (Setara SMA)",
};

const KELOMPOK_LABELS: Record<ModulKesetaraanRow["kelompok"], string> = {
  UMUM: "Kelompok Umum",
  PEMBERDAYAAN: "Pemberdayaan",
  KETERAMPILAN: "Keterampilan",
};

export function ModulKesetaraanView() {
  const isDark = useTenantTheme() === "dark";
  const [modules, setModules] = useState<ModulKesetaraanRow[]>([]);
  const [mapels, setMapels] = useState<MapelOpt[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [filterJenjang, setFilterJenjang] = useState<string>("ALL");
  const [filterKelompok, setFilterKelompok] = useState<string>("ALL");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ModulKesetaraanRow | null>(null);

  const [jenjang, setJenjang] = useState<ModulKesetaraanRow["jenjang"]>("PAKET_B");
  const [kelompok, setKelompok] = useState<ModulKesetaraanRow["kelompok"]>("UMUM");
  const [tingkatan, setTingkatan] = useState("Kelas 7-9");
  const [mapelId, setMapelId] = useState("");
  const [kodeModul, setKodeModul] = useState("");
  const [judulModul, setJudulModul] = useState("");
  const [skkTatapMuka, setSkkTatapMuka] = useState(2);
  const [skkTutorial, setSkkTutorial] = useState(1);
  const [skkMandiri, setSkkMandiri] = useState(1);
  const [deskripsi, setDeskripsi] = useState("");

  const loadData = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    try {
      const res = await fetchWithTimeout("/api/sekolah/modul-kesetaraan", { signal });
      const body = (await res.json()) as { modules?: ModulKesetaraanRow[]; mapels?: MapelOpt[]; error?: string };
      if (!res.ok) throw new Error(body.error || "Gagal memuat modul kesetaraan.");
      setModules(body.modules ?? []);
      setMapels(body.mapels ?? []);
      setError("");
    } catch (failure) {
      if (!isCallerAborted(failure, signal)) {
        setError(describeFetchError(failure, "Modul kesetaraan belum dapat dimuat."));
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadData(controller.signal);
    return () => controller.abort();
  }, [loadData]);

  function openCreate() {
    setEditing(null);
    setJenjang("PAKET_B");
    setKelompok("UMUM");
    setTingkatan("Kelas 7-9");
    setMapelId("");
    setKodeModul("");
    setJudulModul("");
    setSkkTatapMuka(2);
    setSkkTutorial(1);
    setSkkMandiri(1);
    setDeskripsi("");
    setModalOpen(true);
  }

  function openEdit(item: ModulKesetaraanRow) {
    setEditing(item);
    setJenjang(item.jenjang);
    setKelompok(item.kelompok);
    setTingkatan(item.tingkatan);
    setMapelId(item.mapelId ?? "");
    setKodeModul(item.kodeModul);
    setJudulModul(item.judulModul);
    setSkkTatapMuka(item.skkTatapMuka);
    setSkkTutorial(item.skkTutorial);
    setSkkMandiri(item.skkMandiri);
    setDeskripsi(item.deskripsi ?? "");
    setModalOpen(true);
  }

  async function seedCatalog() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await fetchWithTimeout("/api/sekolah/modul-kesetaraan/seed", { method: "POST" });
      const body = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) throw new Error(body.error || "Gagal memuat katalog standar.");
      setNotice(body.message || "Katalog standar dimuat.");
      await loadData();
    } catch (failure) {
      setError(describeFetchError(failure, "Katalog standar belum dapat dimuat."));
    } finally {
      setBusy(false);
    }
  }

  async function handleSave(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const url = editing ? `/api/sekolah/modul-kesetaraan/${editing.id}` : "/api/sekolah/modul-kesetaraan";
      const res = await fetchWithTimeout(url, {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jenjang,
          kelompok,
          tingkatan,
          mapelId: mapelId || null,
          kodeModul,
          judulModul,
          skkTatapMuka,
          skkTutorial,
          skkMandiri,
          deskripsi,
        }),
      });
      const body = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) throw new Error(body.error || "Gagal menyimpan modul.");
      setNotice(body.message || "Modul kesetaraan disimpan.");
      setModalOpen(false);
      await loadData();
    } catch (failure) {
      setError(describeFetchError(failure, "Modul belum dapat disimpan."));
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(id: string) {
    setBusy(true);
    setError("");
    try {
      const res = await fetchWithTimeout(`/api/sekolah/modul-kesetaraan/${id}`, { method: "DELETE" });
      const body = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) throw new Error(body.error || "Gagal menghapus modul.");
      setNotice(body.message || "Modul dihapus.");
      await loadData();
    } catch (failure) {
      setError(describeFetchError(failure, "Modul belum dapat dihapus."));
    } finally {
      setBusy(false);
    }
  }

  const filtered = useMemo(
    () =>
      modules.filter(
        (m) =>
          (filterJenjang === "ALL" || m.jenjang === filterJenjang) &&
          (filterKelompok === "ALL" || m.kelompok === filterKelompok),
      ),
    [modules, filterJenjang, filterKelompok],
  );

  const skkTotals = useMemo(
    () =>
      filtered.reduce(
        (acc, m) => ({
          tm: acc.tm + m.skkTatapMuka,
          tut: acc.tut + m.skkTutorial,
          man: acc.man + m.skkMandiri,
          total: acc.total + m.skkTotal,
        }),
        { tm: 0, tut: 0, man: 0, total: 0 },
      ),
    [filtered],
  );

  const mapelNames = useMemo(() => new Map(mapels.map((m) => [m.id, m.nama])), [mapels]);

  return (
    <section className="dashboard-glass space-y-6 rounded-2xl p-6">
      <DashboardHero
        eyebrow="Kurikulum Kesetaraan · Paket Basic+"
        title="Modul Kesetaraan & Bobot SKK"
        description="Kelola struktur kelompok mata pelajaran Umum, Pemberdayaan, dan Keterampilan beserta Satuan Kredit Kompetensi (SKK) untuk Paket A, B, dan C."
        action={
          <div className="flex flex-wrap gap-2">
            {modules.length === 0 && !loading && (
              <button type="button" disabled={busy} onClick={() => void seedCatalog()} className="dashboard-hero-secondary rounded-xl px-4 py-2.5 text-xs font-bold">
                <Sparkles size={15} className="inline mr-1.5" />
                Muat Katalog Standar
              </button>
            )}
            <button type="button" onClick={openCreate} className="dashboard-hero-action">
              <Plus size={16} aria-hidden="true" />
              Tambah Modul SKK
            </button>
          </div>
        }
      />

      {error && <p role="alert" className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">{notice}</p>}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          { label: "Total Modul Aktif", value: filtered.length, note: "Terfilter saat ini" },
          { label: "SKK Tatap Muka", value: skkTotals.tm, note: "Bobot pertemuan kelas" },
          { label: "SKK Tutorial", value: skkTotals.tut, note: "Pendampingan tutor" },
          { label: "Total Beban SKK", value: skkTotals.total, note: "Tatap muka + tutorial + mandiri" },
        ].map((card) => (
          <div key={card.label} className={`rounded-2xl p-4 ${panelClass(isDark)}`}>
            <p className={`text-xs font-semibold ${isDark ? "text-slate-400" : "text-slate-600"}`}>{card.label}</p>
            <p className="mt-1 text-2xl font-black tabular-nums">{card.value}</p>
            <p className={`mt-1 text-[11px] ${isDark ? "text-slate-400" : "text-slate-500"}`}>{card.note}</p>
          </div>
        ))}
      </div>

      <div className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4 ${panelClass(isDark)}`}>
        <div className="flex flex-wrap items-center gap-2">
          {(["ALL", "PAKET_A", "PAKET_B", "PAKET_C"] as const).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilterJenjang(key)}
              className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                filterJenjang === key
                  ? isDark
                    ? "bg-amber-400 text-slate-950"
                    : "bg-sky-700 text-white"
                  : isDark
                    ? "bg-slate-800 text-slate-300 hover:bg-slate-700"
                    : "bg-slate-100 text-slate-700 hover:bg-sky-100"
              }`}
            >
              {key === "ALL" ? "Semua Jenjang" : JENJANG_LABELS[key]}
            </button>
          ))}
        </div>
        <select
          aria-label="Filter kelompok kurikulum"
          value={filterKelompok}
          onChange={(e) => setFilterKelompok(e.target.value)}
          className={`rounded-xl px-3.5 py-2 text-xs font-bold ${isDark ? "border border-slate-700 bg-slate-950 text-white" : "glass-input"}`}
        >
          <option value="ALL">Semua Kelompok Mapel</option>
          <option value="UMUM">Kelompok Umum</option>
          <option value="PEMBERDAYAAN">Pemberdayaan</option>
          <option value="KETERAMPILAN">Keterampilan</option>
        </select>
      </div>

      {loading ? (
        <CardGridSkeleton count={3} columns={3} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="Belum ada modul kesetaraan pada filter ini"
          description="Muat katalog standar Paket A, B, dan C atau tambahkan modul & bobot SKK secara manual."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              {modules.length === 0 && (
                <button type="button" disabled={busy} onClick={() => void seedCatalog()} className="master-primary px-4 py-2.5 text-xs">
                  Muat Katalog Standar PKBM
                </button>
              )}
              <button type="button" onClick={openCreate} className="rounded-xl border border-sky-300 bg-sky-50 px-4 py-2.5 text-xs font-bold text-sky-900">
                + Tambah Modul Baru
              </button>
            </div>
          }
        />
      ) : (
        <div className={`overflow-x-auto rounded-2xl ${panelClass(isDark)}`}>
          <table className="w-full text-left text-sm">
            <thead>
              <tr className={`border-b text-xs font-bold uppercase ${isDark ? "border-slate-800 text-slate-400" : "border-slate-200 text-slate-600"}`}>
                <th className="px-4 py-3">Kode &amp; Modul</th>
                <th className="px-4 py-3">Jenjang / Tingkatan</th>
                <th className="px-4 py-3">Kelompok</th>
                <th className="px-4 py-3 text-center">TM</th>
                <th className="px-4 py-3 text-center">Tutorial</th>
                <th className="px-4 py-3 text-center">Mandiri</th>
                <th className="px-4 py-3 text-center">Total SKK</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className={`divide-y ${isDark ? "divide-slate-800" : "divide-slate-200/70"}`}>
              {filtered.map((item) => (
                <tr key={item.id}>
                  <td className="px-4 py-3">
                    <p className="text-[11px] font-bold text-sky-600">{item.kodeModul}</p>
                    <p className="font-bold">{item.judulModul}</p>
                    {item.mapelId && mapelNames.get(item.mapelId) && (
                      <p className={`text-xs ${isDark ? "text-slate-400" : "text-slate-500"}`}>Mapel: {mapelNames.get(item.mapelId)}</p>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <span className="font-bold">{JENJANG_LABELS[item.jenjang]}</span>
                    <p className={isDark ? "text-slate-400" : "text-slate-500"}>{item.tingkatan}</p>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex rounded-lg px-2.5 py-1 text-[11px] font-bold ${isDark ? "bg-slate-800 text-amber-300" : "bg-sky-50 text-sky-900"}`}>
                      {KELOMPOK_LABELS[item.kelompok]}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-center tabular-nums font-semibold">{item.skkTatapMuka}</td>
                  <td className="px-4 py-3 text-center tabular-nums font-semibold">{item.skkTutorial}</td>
                  <td className="px-4 py-3 text-center tabular-nums font-semibold">{item.skkMandiri}</td>
                  <td className="px-4 py-3 text-center tabular-nums font-black text-emerald-600">{item.skkTotal} SKK</td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex gap-2">
                      <button type="button" onClick={() => openEdit(item)} className="rounded-lg border border-sky-300 px-2.5 py-1 text-xs font-bold text-sky-700 hover:bg-sky-50">
                        Edit
                      </button>
                      <button type="button" disabled={busy} onClick={() => void handleDelete(item.id)} className="rounded-lg border border-rose-300 p-1.5 text-rose-700 hover:bg-rose-50" aria-label={`Hapus ${item.judulModul}`}>
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {modalOpen && (
        <SchoolModal
          title={editing ? "Edit Modul & Bobot SKK" : "Tambah Modul Kesetaraan"}
          titleIcon={<Layers size={18} className="text-sky-700" />}
          onClose={() => setModalOpen(false)}
        >
          <form onSubmit={handleSave} className="mt-4 space-y-3 text-sm">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block font-semibold">
                Jenjang Kesetaraan
                <select value={jenjang} onChange={(e) => setJenjang(e.target.value as ModulKesetaraanRow["jenjang"])} className={inputClass(false)}>
                  <option value="PAKET_A">Paket A (Setara SD)</option>
                  <option value="PAKET_B">Paket B (Setara SMP)</option>
                  <option value="PAKET_C">Paket C (Setara SMA)</option>
                </select>
              </label>
              <label className="block font-semibold">
                Kelompok Kurikulum
                <select value={kelompok} onChange={(e) => setKelompok(e.target.value as ModulKesetaraanRow["kelompok"])} className={inputClass(false)}>
                  <option value="UMUM">Kelompok Umum</option>
                  <option value="PEMBERDAYAAN">Pemberdayaan</option>
                  <option value="KETERAMPILAN">Keterampilan</option>
                </select>
              </label>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block font-semibold">
                Tingkatan Kelas
                <input required value={tingkatan} onChange={(e) => setTingkatan(e.target.value)} placeholder="Mis. Kelas 7-9" className={inputClass(false)} />
              </label>
              <label className="block font-semibold">
                Tautkan Mata Pelajaran
                <select value={mapelId} onChange={(e) => setMapelId(e.target.value)} className={inputClass(false)}>
                  <option value="">-- Opsional / Umum --</option>
                  {mapels.map((m) => (
                    <option key={m.id} value={m.id}>{m.nama}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="block font-semibold">
                Kode Modul
                <input required value={kodeModul} onChange={(e) => setKodeModul(e.target.value)} placeholder="PB-MTK-02" className={inputClass(false)} />
              </label>
              <label className="block font-semibold sm:col-span-2">
                Judul Modul
                <input required value={judulModul} onChange={(e) => setJudulModul(e.target.value)} placeholder="Aljabar Kontekstual" className={inputClass(false)} />
              </label>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <label className="block font-semibold">
                SKK Tatap Muka
                <input type="number" min={0} max={20} value={skkTatapMuka} onChange={(e) => setSkkTatapMuka(Number(e.target.value))} className={inputClass(false)} />
              </label>
              <label className="block font-semibold">
                SKK Tutorial
                <input type="number" min={0} max={20} value={skkTutorial} onChange={(e) => setSkkTutorial(Number(e.target.value))} className={inputClass(false)} />
              </label>
              <label className="block font-semibold">
                SKK Mandiri
                <input type="number" min={0} max={20} value={skkMandiri} onChange={(e) => setSkkMandiri(Number(e.target.value))} className={inputClass(false)} />
              </label>
            </div>
            <label className="block font-semibold">
              Deskripsi Singkat
              <textarea rows={2} value={deskripsi} onChange={(e) => setDeskripsi(e.target.value)} className={inputClass(false)} />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModalOpen(false)} className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700">
                Batal
              </button>
              <button type="submit" disabled={busy} className="master-primary px-5 py-2.5 text-xs">
                {busy ? "Menyimpan..." : "Simpan Modul SKK"}
              </button>
            </div>
          </form>
        </SchoolModal>
      )}
    </section>
  );
}

// ==========================================
// 2. AGENDA & JURNAL MENGAJAR (BASIC+)
// ==========================================
type AgendaRow = {
  id: string;
  tanggal: string;
  jamKe: string;
  metode: "TATAP_MUKA" | "TUTORIAL" | "MANDIRI";
  materiPokok: string;
  hadirCount: number;
  tidakHadirCount: number;
  catatanGuru: string | null;
  kelas: { id: string; nama: string };
  mapel: { id: string; nama: string };
  guru: { id: string; nama: string };
};

const METODE_LABELS: Record<AgendaRow["metode"], string> = {
  TATAP_MUKA: "Tatap Muka",
  TUTORIAL: "Tutorial",
  MANDIRI: "Belajar Mandiri",
};

export function AgendaMengajarView() {
  const isDark = useTenantTheme() === "dark";
  const [agenda, setAgenda] = useState<AgendaRow[]>([]);
  const [kelasList, setKelasList] = useState<KelasOpt[]>([]);
  const [mapelList, setMapelList] = useState<MapelOpt[]>([]);
  const [guruList, setGuruList] = useState<GuruOpt[]>([]);
  const [tahunList, setTahunList] = useState<TahunOpt[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [tanggal, setTanggal] = useState(() => new Date().toISOString().slice(0, 10));
  const [kelasId, setKelasId] = useState("");
  const [mapelId, setMapelId] = useState("");
  const [guruId, setGuruId] = useState("");
  const [tahunAjaranId, setTahunAjaranId] = useState("");
  const [jamKe, setJamKe] = useState("08:00 - 09:30");
  const [metode, setMetode] = useState<AgendaRow["metode"]>("TATAP_MUKA");
  const [hadirCount, setHadirCount] = useState(12);
  const [tidakHadirCount, setTidakHadirCount] = useState(0);
  const [materiPokok, setMateriPokok] = useState("");
  const [catatanGuru, setCatatanGuru] = useState("");
  const [filterKelas, setFilterKelas] = useState("ALL");

  const loadData = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    try {
      const res = await fetchWithTimeout("/api/sekolah/agenda-mengajar", { signal });
      const body = (await res.json()) as {
        agenda?: AgendaRow[];
        kelas?: KelasOpt[];
        mapel?: MapelOpt[];
        guru?: GuruOpt[];
        tahunAjaran?: TahunOpt[];
        error?: string;
      };
      if (!res.ok) throw new Error(body.error || "Gagal memuat jurnal mengajar.");
      setAgenda(body.agenda ?? []);
      setKelasList(body.kelas ?? []);
      setMapelList(body.mapel ?? []);
      setGuruList(body.guru ?? []);
      setTahunList(body.tahunAjaran ?? []);
      if (body.kelas?.[0] && !kelasId) setKelasId(body.kelas[0].id);
      if (body.mapel?.[0] && !mapelId) setMapelId(body.mapel[0].id);
      if (body.guru?.[0] && !guruId) setGuruId(body.guru[0].id);
      if (body.tahunAjaran?.[0] && !tahunAjaranId) setTahunAjaranId(body.tahunAjaran[0].id);
      setError("");
    } catch (failure) {
      if (!isCallerAborted(failure, signal)) {
        setError(describeFetchError(failure, "Agenda mengajar belum dapat dimuat."));
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [kelasId, mapelId, guruId, tahunAjaranId]);

  useEffect(() => {
    const controller = new AbortController();
    void loadData(controller.signal);
    return () => controller.abort();
  }, [loadData]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await fetchWithTimeout("/api/sekolah/agenda-mengajar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tanggal,
          kelasId,
          mapelId,
          guruId,
          tahunAjaranId: tahunAjaranId || undefined,
          jamKe,
          metode,
          hadirCount,
          tidakHadirCount,
          materiPokok,
          catatanGuru,
        }),
      });
      const body = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) throw new Error(body.error || "Gagal mencatat jurnal mengajar.");
      setNotice(body.message || "Jurnal mengajar disimpan.");
      setMateriPokok("");
      setCatatanGuru("");
      await loadData();
    } catch (failure) {
      setError(describeFetchError(failure, "Jurnal mengajar belum dapat disimpan."));
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(id: string) {
    setBusy(true);
    setError("");
    try {
      const res = await fetchWithTimeout(`/api/sekolah/agenda-mengajar/${id}`, { method: "DELETE" });
      const body = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) throw new Error(body.error || "Gagal menghapus jurnal.");
      setNotice(body.message || "Jurnal dihapus.");
      await loadData();
    } catch (failure) {
      setError(describeFetchError(failure, "Jurnal belum dapat dihapus."));
    } finally {
      setBusy(false);
    }
  }

  const filtered = agenda.filter((a) => filterKelas === "ALL" || a.kelas.id === filterKelas);

  return (
    <section className="dashboard-glass space-y-6 rounded-2xl p-6">
      <DashboardHero
        eyebrow="Akademik & KBM · Paket Basic+"
        title="Agenda & Jurnal Mengajar Tutor"
        description="Catat aktivitas harian KBM tatap muka, tutorial, dan belajar mandiri beserta materi pokok serta ringkasan kehadiran warga belajar."
      />

      {error && <p role="alert" className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">{notice}</p>}

      <form onSubmit={handleSubmit} className={`space-y-4 rounded-2xl p-5 ${panelClass(isDark)}`}>
        <h3 className="flex items-center gap-2 text-base font-bold">
          <FileText size={18} className="text-sky-600" />
          Catat Jurnal Pertemuan Baru
        </h3>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block text-xs font-bold">
            Tanggal
            <input type="date" required value={tanggal} onChange={(e) => setTanggal(e.target.value)} className={inputClass(isDark)} />
          </label>
          <label className="block text-xs font-bold">
            Kelas / Rombel
            <select required value={kelasId} onChange={(e) => setKelasId(e.target.value)} className={inputClass(isDark)}>
              <option value="">-- Pilih Kelas --</option>
              {kelasList.map((k) => <option key={k.id} value={k.id}>{k.nama}</option>)}
            </select>
          </label>
          <label className="block text-xs font-bold">
            Mata Pelajaran
            <select required value={mapelId} onChange={(e) => setMapelId(e.target.value)} className={inputClass(isDark)}>
              <option value="">-- Pilih Mapel --</option>
              {mapelList.map((m) => <option key={m.id} value={m.id}>{m.nama}</option>)}
            </select>
          </label>
          <label className="block text-xs font-bold">
            Tutor Pengampu
            <select required value={guruId} onChange={(e) => setGuruId(e.target.value)} className={inputClass(isDark)}>
              <option value="">-- Pilih Tutor --</option>
              {guruList.map((g) => <option key={g.id} value={g.id}>{g.nama}</option>)}
            </select>
          </label>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block text-xs font-bold">
            Metode Pembelajaran
            <select value={metode} onChange={(e) => setMetode(e.target.value as AgendaRow["metode"])} className={inputClass(isDark)}>
              <option value="TATAP_MUKA">Tatap Muka</option>
              <option value="TUTORIAL">Tutorial</option>
              <option value="MANDIRI">Mandiri</option>
            </select>
          </label>
          <label className="block text-xs font-bold">
            Jam Ke / Waktu
            <input value={jamKe} onChange={(e) => setJamKe(e.target.value)} placeholder="08:00 - 09:30" className={inputClass(isDark)} />
          </label>
          <label className="block text-xs font-bold">
            Warga Belajar Hadir
            <input type="number" min={0} max={500} value={hadirCount} onChange={(e) => setHadirCount(Number(e.target.value))} className={inputClass(isDark)} />
          </label>
          <label className="block text-xs font-bold">
            Tidak Hadir (Izin/Alpa)
            <input type="number" min={0} max={500} value={tidakHadirCount} onChange={(e) => setTidakHadirCount(Number(e.target.value))} className={inputClass(isDark)} />
          </label>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-xs font-bold">
            Pokok Bahasan / Materi
            <input required value={materiPokok} onChange={(e) => setMateriPokok(e.target.value)} placeholder="Contoh: Teks Laporan Hasil Observasi & Diskusi" className={inputClass(isDark)} />
          </label>
          <label className="block text-xs font-bold">
            Catatan Kehadiran / Tindak Lanjut Tutor
            <input value={catatanGuru} onChange={(e) => setCatatanGuru(e.target.value)} placeholder="Catatan evaluasi pertemuan" className={inputClass(isDark)} />
          </label>
        </div>

        <div className="flex justify-end">
          <button type="submit" disabled={busy || !kelasId || !mapelId || !guruId} className="master-primary gap-2 px-5 py-2.5 text-xs">
            <Save size={15} />
            {busy ? "Menyimpan..." : "Simpan Jurnal Mengajar"}
          </button>
        </div>
      </form>

      <div className={`space-y-4 rounded-2xl p-5 ${panelClass(isDark)}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-bold">Riwayat Jurnal Mengajar ({filtered.length})</h3>
          <select
            aria-label="Filter riwayat berdasarkan kelas"
            value={filterKelas}
            onChange={(e) => setFilterKelas(e.target.value)}
            className={`rounded-xl px-3 py-2 text-xs font-bold ${isDark ? "border border-slate-700 bg-slate-950 text-white" : "glass-input"}`}
          >
            <option value="ALL">Semua Kelas</option>
            {kelasList.map((k) => <option key={k.id} value={k.id}>{k.nama}</option>)}
          </select>
        </div>

        {loading ? (
          <CardGridSkeleton count={3} columns={3} />
        ) : filtered.length === 0 ? (
          <EmptyState title="Belum ada jurnal mengajar tercatat" description="Isi form di atas untuk mendokumentasikan pertemuan KBM tutor." />
        ) : (
          <div className="space-y-3">
            {filtered.map((row) => (
              <div key={row.id} className={`flex flex-col justify-between gap-3 rounded-xl border p-4 sm:flex-row sm:items-center ${isDark ? "border-slate-800 bg-slate-950/60" : "border-slate-200 bg-slate-50/80"}`}>
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-1 font-bold text-sky-600">
                      <CalendarDays size={13} />
                      {new Date(row.tanggal).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" })} · {row.jamKe}
                    </span>
                    <span className="rounded bg-indigo-100 px-2 py-0.5 text-[10px] font-extrabold text-indigo-900">{METODE_LABELS[row.metode] ?? row.metode}</span>
                    <span className="font-bold">{row.kelas.nama}</span>
                    <span>· {row.mapel.nama}</span>
                  </div>
                  <p className="text-sm font-bold">{row.materiPokok}</p>
                  <p className={`text-xs ${isDark ? "text-slate-400" : "text-slate-600"}`}>
                    Tutor: <strong>{row.guru.nama}</strong> · Kehadiran: <strong className="text-emerald-600">{row.hadirCount} Hadir</strong> / {row.tidakHadirCount} Tidak Hadir
                    {row.catatanGuru ? ` · Catatan: ${row.catatanGuru}` : ""}
                  </p>
                </div>
                <button type="button" disabled={busy} onClick={() => void handleDelete(row.id)} className="self-start rounded-lg border border-rose-300 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-50 sm:self-center">
                  Hapus
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

// ==========================================
// 3. CEK & CETAK E-RAPORT (REGULER+)
// ==========================================
type RaportExtraBiodata = {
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
};

type RaportP5Item = {
  id: string;
  dimensi: string;
  judulProjek: string;
  tingkatCapaian: P5AchievementLevel;
  deskripsi: string;
};

type RaportEkskulItem = {
  id: string;
  kegiatan: string;
  predikat: string;
  keterangan: string;
};

type RaportPrestasiItem = {
  id: string;
  jenis: string;
  keterangan: string;
};

type RaportStudentExtra = {
  biodata: RaportExtraBiodata;
  p5: {
    judulTemaUtama: string;
    catatanProses: string;
    items: RaportP5Item[];
  };
  ekstrakurikuler: RaportEkskulItem[];
  prestasi: RaportPrestasiItem[];
  workflowStatus?: RaportWorkflowStatus;
  ketidakhadiran?: RaportAttendanceOverride;
};

type InlineGradeCell = { mandiri: string; simulasi: string; catatan: string };

type StudentRaportDraft = {
  inlineGrades: Record<string, InlineGradeCell>;
  catatanWali: string;
  statusKenaikan: string;
  raportExtra: RaportStudentExtra;
  workflowStatus: RaportWorkflowStatus;
  dirty: boolean;
  updatedAt: number;
};

type RaportSiswaItem = {
  id: string;
  nama: string;
  nisn: string;
  jenjang: string | null;
  tempatLahir?: string | null;
  tanggalLahir?: string | null;
  jenisKelamin?: string | null;
  alamatLengkap?: string | null;
  desaKelurahan?: string | null;
  kecamatan?: string | null;
  namaAyah?: string | null;
  pekerjaanAyah?: string | null;
  namaIbu?: string | null;
  namaIbuKandung?: string | null;
  pekerjaanIbu?: string | null;
  namaWali?: string | null;
  pekerjaanWali?: string | null;
  sekolahAsal?: string | null;
  npsnAsal?: string | null;
  tanggalMasuk?: string | null;
  jalurPendaftaran?: string | null;
  urlSuratPindah?: string | null;
};

type RaportPayload = {
  sekolah: { nama: string; npsn: string | null; alamat: string | null; kabupatenKota: string | null; kepalaSekolah: string | null; logoUrl: string | null };
  kopSurat?: SchoolProfile;
  defaultPaketCTrack?: PaketCTrack | null;
  kelasList: KelasOpt[];
  tahunList: TahunOpt[];
  selectedKelasId: string;
  selectedTahunId: string;
  waliKelasNama: string | null;
  mapel: Array<MapelOpt & { skk: number }>;
  siswa: RaportSiswaItem[];
  nilai: Array<{
    id: string;
    siswaId: string;
    mapelId: string;
    nilaiMandiri: number;
    nilaiSimulasi: number;
    nilaiAkhir: number;
    catatanKompetensi: string | null;
    sumberNilai?: RaportScoreSource;
  }>;
  catatan: Array<{
    siswaId: string;
    catatanWali: string | null;
    statusKenaikan: string;
    raportDiterbitkan?: boolean;
    raportDiterbitkanPada?: string | null;
  }>;
  raportExtras?: Record<string, RaportStudentExtra>;
  attendanceRecap?: Record<string, RaportAttendanceCounts>;
};

const DEFAULT_CATATAN_WALI = "Terus tingkatkan ketekunan dalam pembelajaran mandiri dan tatap muka.";
const RAPORT_DRAFT_STORAGE_PREFIX = "siput_raport_drafts_v1";

type EraporScopedSettings = {
  titiMangsa: string;
  titiMangsaLocked: boolean;
  watermarkMode: RaportWatermarkMode;
  watermarkOpacity: number;
  watermarkSize: number;
  paperSize: RaportPaperSize;
  showKopSurat: boolean;
  showSkkColumn: boolean;
  jurusan: PaketCTrack;
  updatedAt: number;
};

function buildEraporSettingsKey(npsn: string | null | undefined, tahunAjaran: string, semester: string): string {
  const cleanNpsn = (npsn ?? "").trim() || "default";
  const cleanTahun = tahunAjaran.trim() || "default";
  const cleanSem = semester.trim() || "default";
  return `erapor_settings:${cleanNpsn}:${cleanTahun}:${cleanSem}`;
}

function getTodayIsoLocal(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatShortIdDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!match) return "";
  return `${match[3]}/${match[2]}/${match[1]}`;
}

function readScopedEraporSettings(scopeKey: string): EraporScopedSettings | null {
  if (!scopeKey || typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(scopeKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<EraporScopedSettings> | null;
    if (!parsed || typeof parsed !== "object") return null;
    const wm =
      parsed.watermarkMode === "logo_lembaga" || parsed.watermarkMode === "tut_wuri" || parsed.watermarkMode === "none"
        ? parsed.watermarkMode
        : "logo_lembaga";
    const paperSize: RaportPaperSize = parsed.paperSize === "f4" ? "f4" : "a4";
    const rawOpacity = Number(parsed.watermarkOpacity);
    const watermarkOpacity = Number.isFinite(rawOpacity) ? Math.min(15, Math.max(5, Math.round(rawOpacity))) : 7;
    const rawSize = Number(parsed.watermarkSize);
    const watermarkSize = Number.isFinite(rawSize) ? Math.min(420, Math.max(180, Math.round(rawSize))) : 280;
    const jurusan: PaketCTrack = parsed.jurusan === "IPA" ? "IPA" : "IPS";
    return {
      titiMangsa: typeof parsed.titiMangsa === "string" && /^\d{4}-\d{2}-\d{2}$/.test(parsed.titiMangsa) ? parsed.titiMangsa : "",
      titiMangsaLocked: Boolean(parsed.titiMangsaLocked),
      watermarkMode: wm,
      watermarkOpacity,
      watermarkSize,
      paperSize,
      showKopSurat: parsed.showKopSurat !== false,
      showSkkColumn: parsed.showSkkColumn !== false,
      jurusan,
      updatedAt: typeof parsed.updatedAt === "number" ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

function writeScopedEraporSettings(scopeKey: string, settings: EraporScopedSettings) {
  if (!scopeKey || typeof window === "undefined") return;
  window.localStorage.setItem(scopeKey, JSON.stringify(settings));
}

function raportDraftStorageKey(kId: string, tId: string): string {
  return `${RAPORT_DRAFT_STORAGE_PREFIX}:${kId}:${tId}`;
}

function raportDraftEntryKey(kId: string, tId: string, siswaId: string): string {
  return `${kId}::${tId}::${siswaId}`;
}

function readStoredRaportDrafts(kId: string, tId: string): Record<string, StudentRaportDraft> {
  if (!kId || !tId || typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(raportDraftStorageKey(kId, tId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, StudentRaportDraft> = {};
    for (const [siswaId, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!value || typeof value !== "object" || Array.isArray(value)) continue;
      const rec = value as Partial<StudentRaportDraft>;
      if (!rec.dirty || !rec.inlineGrades || typeof rec.inlineGrades !== "object") continue;
      out[raportDraftEntryKey(kId, tId, siswaId)] = {
        inlineGrades: rec.inlineGrades,
        catatanWali: typeof rec.catatanWali === "string" ? rec.catatanWali : DEFAULT_CATATAN_WALI,
        statusKenaikan: typeof rec.statusKenaikan === "string" ? rec.statusKenaikan : "NAIK_KELAS",
        raportExtra: rec.raportExtra ?? createEmptyRaportExtra(),
        workflowStatus: rec.workflowStatus === "SIAP_CETAK" ? "SIAP_CETAK" : "DRAFT",
        dirty: true,
        updatedAt: typeof rec.updatedAt === "number" ? rec.updatedAt : Date.now(),
      };
    }
    return out;
  } catch {
    return {};
  }
}

function writeStoredRaportDrafts(kId: string, tId: string, allDrafts: Record<string, StudentRaportDraft>) {
  if (!kId || !tId || typeof window === "undefined") return;
  try {
    const prefix = `${kId}::${tId}::`;
    const scoped: Record<string, StudentRaportDraft> = {};
    for (const [entryKey, value] of Object.entries(allDrafts)) {
      if (!entryKey.startsWith(prefix) || !value.dirty) continue;
      const siswaId = entryKey.slice(prefix.length);
      if (siswaId) scoped[siswaId] = value;
    }
    if (Object.keys(scoped).length === 0) {
      window.localStorage.removeItem(raportDraftStorageKey(kId, tId));
    } else {
      window.localStorage.setItem(raportDraftStorageKey(kId, tId), JSON.stringify(scoped));
    }
  } catch {
    // Ignore storage quota / private mode errors
  }
}

function createEmptyRaportExtra(): RaportStudentExtra {
  return {
    biodata: {},
    p5: { judulTemaUtama: "", catatanProses: "", items: [] },
    ekstrakurikuler: [],
    prestasi: [],
  };
}

function formatDateInputValue(raw?: string | null): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10);
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toISOString().slice(0, 10);
}

function buildDefaultStudentBiodata(siswa: RaportSiswaItem, saved?: RaportExtraBiodata, hasTransferScores = false): RaportExtraBiodata {
  const alamatParts = [siswa.alamatLengkap, siswa.desaKelurahan, siswa.kecamatan]
    .map((p) => (p ?? "").trim())
    .filter(Boolean);
  const parentNames = [siswa.namaWali, siswa.namaAyah, siswa.namaIbu || siswa.namaIbuKandung]
    .map((p) => (p ?? "").trim())
    .filter(Boolean);
  const defaultParentName = siswa.namaWali?.trim()
    ? siswa.namaWali.trim()
    : [siswa.namaAyah?.trim(), (siswa.namaIbu || siswa.namaIbuKandung)?.trim()].filter(Boolean).join(" / ") || parentNames[0] || "";
  const defaultParentJob = siswa.pekerjaanWali?.trim()
    ? siswa.pekerjaanWali.trim()
    : [siswa.pekerjaanAyah?.trim(), siswa.pekerjaanIbu?.trim()].filter(Boolean).join(" / ") || "";
  const jalurTransfer = /pindah|mutasi/i.test(siswa.jalurPendaftaran ?? "");
  const inferredTransfer = Boolean(
    saved?.isSiswaPindahan ??
      (hasTransferScores || jalurTransfer || Boolean(siswa.urlSuratPindah) || Boolean(saved?.keteranganPindah?.trim())),
  );

  return {
    anakKe: saved?.anakKe ?? "",
    tempatLahir: saved?.tempatLahir ?? (siswa.tempatLahir ?? ""),
    tanggalLahir: saved?.tanggalLahir ?? formatDateInputValue(siswa.tanggalLahir),
    jenisKelamin: saved?.jenisKelamin ?? (siswa.jenisKelamin ?? ""),
    alamat: saved?.alamat ?? alamatParts.join(", "),
    namaOrangTuaWali: saved?.namaOrangTuaWali ?? defaultParentName,
    pekerjaanOrangTuaWali: saved?.pekerjaanOrangTuaWali ?? defaultParentJob,
    asalLembaga: saved?.asalLembaga ?? (siswa.sekolahAsal ?? ""),
    tanggalMasuk: saved?.tanggalMasuk ?? formatDateInputValue(siswa.tanggalMasuk),
    semesterMasuk: saved?.semesterMasuk ?? "",
    keteranganPindah: saved?.keteranganPindah ?? "",
    isSiswaPindahan: inferredTransfer,
  };
}

const STATUS_KENAIKAN_LABELS: Record<string, string> = {
  PROSES: "Proses Penilaian Semester",
  NAIK_KELAS: "Naik ke Tingkat Berikutnya",
  LULUS: "Lulus Pendidikan Kesetaraan",
  TINGGAL_KELAS: "Perlu Pengulangan Modul",
};

function predikatNilai(skor: number): string {
  if (skor >= 90) return "A (Sangat Baik)";
  if (skor >= 80) return "B (Baik)";
  if (skor >= 70) return "C (Cukup)";
  return "D (Perlu Bimbingan)";
}

function detectKurikulumMerdekaPhase(kelasName: string, jenjang?: string | null): { program: string; fase: string } {
  const text = `${kelasName} ${jenjang ?? ""}`.toLowerCase();
  const gradeMatch = text.match(/\b(?:kelas|kls|tingkat)?\s*(1[0-2]|[1-9])\b/);
  const grade = gradeMatch ? Number(gradeMatch[1]) : null;

  if (grade !== null) {
    if (grade <= 2) return { program: "Program Paket A (Setara SD)", fase: "Fase A" };
    if (grade <= 4) return { program: "Program Paket A (Setara SD)", fase: "Fase B" };
    if (grade <= 6) return { program: "Program Paket A (Setara SD)", fase: "Fase C" };
    if (grade <= 9) return { program: "Program Paket B (Setara SMP)", fase: "Fase D" };
    if (grade === 10) return { program: "Program Paket C (Setara SMA)", fase: "Fase E" };
    return { program: "Program Paket C (Setara SMA)", fase: "Fase F" };
  }

  if (text.includes("paket a")) return { program: "Program Paket A (Setara SD)", fase: "Fase A / B / C" };
  if (text.includes("paket b")) return { program: "Program Paket B (Setara SMP)", fase: "Fase D" };
  if (text.includes("paket c")) return { program: "Program Paket C (Setara SMA)", fase: "Fase E / F" };
  return { program: "Pendidikan Kesetaraan", fase: "Fase Kesetaraan" };
}

function isPemberdayaanKeterampilanMapel(mapelNama: string): boolean {
  return /\b(pemberdayaan|keterampilan|prakarya|kewirausahaan|vokasi|tata boga|tata busana|komputer|tik|teknologi informasi|informatika|p5|projek|proyek|kerajinan|pertanian|budidaya)\b/i.test(
    mapelNama,
  );
}

function buildServerDraftForStudent(siswa: RaportSiswaItem, payload: RaportPayload): StudentRaportDraft {
  const catatanObj = payload.catatan.find((c) => c.siswaId === siswa.id) ?? null;
  const studentNilaiRows = payload.nilai.filter((n) => n.siswaId === siswa.id);
  const byMapel = new Map(studentNilaiRows.map((n) => [n.mapelId, n]));
  const hasTransferScores = studentNilaiRows.some(
    (n) => parseRaportCompetencyNote(n.catatanKompetensi, n.sumberNilai).isTransferLeger,
  );
  const inlineGrades: Record<string, InlineGradeCell> = {};
  for (const m of payload.mapel) {
    const existing = byMapel.get(m.id);
    const parsedNote = parseRaportCompetencyNote(existing?.catatanKompetensi, existing?.sumberNilai);
    inlineGrades[m.id] = {
      mandiri: existing ? String(existing.nilaiMandiri) : "",
      simulasi: existing ? String(existing.nilaiSimulasi) : "",
      catatan: parsedNote.cleanNote ?? "",
    };
  }
  const savedExtra = payload.raportExtras?.[siswa.id];
  const workflowStatus: RaportWorkflowStatus =
    savedExtra?.workflowStatus === "SIAP_CETAK" || savedExtra?.workflowStatus === "DRAFT"
      ? savedExtra.workflowStatus
      : catatanObj?.raportDiterbitkan
        ? "SIAP_CETAK"
        : "DRAFT";

  const raportExtra: RaportStudentExtra = {
    biodata: buildDefaultStudentBiodata(siswa, savedExtra?.biodata, hasTransferScores),
    p5: {
      judulTemaUtama: savedExtra?.p5?.judulTemaUtama ?? "",
      catatanProses: savedExtra?.p5?.catatanProses ?? "",
      items: (savedExtra?.p5?.items ?? []).map((item) => ({
        ...item,
        tingkatCapaian: (["MB", "SB", "BSH", "SAB"].includes(item.tingkatCapaian)
          ? item.tingkatCapaian
          : "BSH") as P5AchievementLevel,
      })),
    },
    ekstrakurikuler: savedExtra?.ekstrakurikuler ?? [],
    prestasi: savedExtra?.prestasi ?? [],
    workflowStatus,
    ...(savedExtra?.ketidakhadiran ? { ketidakhadiran: savedExtra.ketidakhadiran } : {}),
  };

  return {
    inlineGrades,
    catatanWali: catatanObj?.catatanWali ?? DEFAULT_CATATAN_WALI,
    statusKenaikan: catatanObj?.statusKenaikan ?? "NAIK_KELAS",
    raportExtra,
    workflowStatus,
    dirty: false,
    updatedAt: 0,
  };
}

function computeLiveFinalScore(cell?: InlineGradeCell): {
  nilaiMandiri: number | null;
  nilaiSimulasi: number | null;
  nilaiAkhir: number | null;
} {
  if (!cell) return { nilaiMandiri: null, nilaiSimulasi: null, nilaiAkhir: null };
  const mTrim = cell.mandiri.trim();
  const sTrim = cell.simulasi.trim();
  const mNum = mTrim !== "" ? Number(mTrim) : null;
  const sNum = sTrim !== "" ? Number(sTrim) : null;
  const validM = mNum !== null && Number.isFinite(mNum) ? mNum : null;
  const validS = sNum !== null && Number.isFinite(sNum) ? sNum : null;
  const nilaiAkhir =
    validM !== null && validS !== null
      ? Math.round(((validM + validS) / 2) * 10) / 10
      : validM !== null
        ? validM
        : validS !== null
          ? validS
          : null;
  return { nilaiMandiri: validM, nilaiSimulasi: validS, nilaiAkhir };
}

export function CekRaportView({ sandboxRole }: { sandboxRole?: "GURU" | "SISWA" } = {}) {
  const isDark = useTenantTheme() === "dark";
  const confirm = useGlassConfirm();
  const [data, setData] = useState<RaportPayload | null>(null);
  const [raportSubTab, setRaportSubTab] = useState<"input" | "raport" | "leger">("input");
  const [kelasId, setKelasId] = useState("");
  const [tahunId, setTahunId] = useState("");
  const [selectedSiswaId, setSelectedSiswaId] = useState("");
  const [expandedInputSiswaId, setExpandedInputSiswaId] = useState<string | null>(null);
  const [expandedRaportSiswaId, setExpandedRaportSiswaId] = useState<string | null>(null);
  const [printSiswaId, setPrintSiswaId] = useState<string | null>(null);
  const [pendingPrint, setPendingPrint] = useState(false);
  const [studentSearch, setStudentSearch] = useState("");
  const [paketCTrack, setPaketCTrack] = useState<PaketCTrack>(() => detectDefaultPaketCTrack(""));
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [savingStudentId, setSavingStudentId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Per-student unsaved draft cache keyed by `${kelasId}::${tahunId}::${siswaId}`
  const [studentDrafts, setStudentDrafts] = useState<Record<string, StudentRaportDraft>>({});
  const [titiMangsaByYear, setTitiMangsaByYear] = useState<Record<string, string>>({});
  const [titiMangsaLockedByScope, setTitiMangsaLockedByScope] = useState<Record<string, boolean>>({});
  const [titiMangsaErrors, setTitiMangsaErrors] = useState<Record<string, string>>({});
  const [printSettingsOpen, setPrintSettingsOpen] = useState(false);
  const [settingsToast, setSettingsToast] = useState("");
  const settingsToastTimerRef = useRef<number | null>(null);
  const showSettingsToast = useCallback((msg: string) => {
    setSettingsToast(msg);
    if (settingsToastTimerRef.current !== null) {
      window.clearTimeout(settingsToastTimerRef.current);
    }
    settingsToastTimerRef.current = window.setTimeout(() => {
      setSettingsToast("");
      settingsToastTimerRef.current = null;
    }, 3500);
  }, []);
  useEffect(() => {
    return () => {
      if (settingsToastTimerRef.current !== null) {
        window.clearTimeout(settingsToastTimerRef.current);
      }
    };
  }, []);
  const [watermarkMode, setWatermarkMode] = useState<RaportWatermarkMode>(() => {
    try {
      const saved = window.localStorage.getItem("siput_raport_watermark_mode");
      if (saved === "logo_lembaga" || saved === "tut_wuri" || saved === "none") {
        return saved;
      }
    } catch {
      // ignore storage errors
    }
    return "logo_lembaga";
  });
  const [paperSize, setPaperSize] = useState<RaportPaperSize>(() => {
    try {
      const saved = window.localStorage.getItem("siput_raport_paper_size");
      if (saved === "f4" || saved === "a4") return saved;
    } catch {
      // ignore storage errors
    }
    return "a4";
  });
  const [watermarkOpacity, setWatermarkOpacity] = useState<number>(() => {
    try {
      const saved = Number(window.localStorage.getItem("siput_raport_watermark_opacity"));
      if (Number.isFinite(saved) && saved >= 5 && saved <= 15) return Math.round(saved);
    } catch {
      // ignore storage errors
    }
    return 7;
  });
  const [watermarkSize, setWatermarkSize] = useState<number>(() => {
    try {
      const saved = Number(window.localStorage.getItem("siput_raport_watermark_size"));
      if (Number.isFinite(saved) && saved >= 180 && saved <= 420) return Math.round(saved);
    } catch {
      // ignore storage errors
    }
    return 280;
  });
  const [showKopSurat, setShowKopSurat] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem("siput_raport_show_kop_surat");
      if (saved === "false") return false;
      if (saved === "true") return true;
    } catch {
      // ignore storage errors
    }
    return true;
  });
  const [showSkkColumn, setShowSkkColumn] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem("siput_raport_show_skk_column");
      if (saved === "false") return false;
      if (saved === "true") return true;
    } catch {
      // ignore storage errors
    }
    return true;
  });

  // Add Tahun Ajaran modal state
  const [addYearOpen, setAddYearOpen] = useState(false);
  const [newYearName, setNewYearName] = useState(() => {
    const y = new Date().getFullYear();
    return `${y}/${y + 1}`;
  });
  const [newYearSemester, setNewYearSemester] = useState<"Ganjil" | "Genap">("Ganjil");

  // Request deduplication, session cache, AbortController, & sequence tracking agar tidak menumpuk (pending)
  const abortControllerRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef(0);
  const lastLoadedKeyRef = useRef<string | null>(null);
  const raportCacheRef = useRef<Map<string, { payload: RaportPayload; ts: number }>>(new Map());

  const applyRaportPayload = useCallback((body: RaportPayload, requestedKelasId: string, requestedTahunId: string) => {
    const resolvedKey = `${body.selectedKelasId}::${body.selectedTahunId}`;
    lastLoadedKeyRef.current = resolvedKey;
    setData(body);
    if (body.selectedKelasId !== requestedKelasId) setKelasId(body.selectedKelasId);
    if (body.selectedTahunId !== requestedTahunId) setTahunId(body.selectedTahunId);
    setSelectedSiswaId((prev) => {
      if (body.siswa.length === 0) return "";
      return body.siswa.some((s) => s.id === prev) ? prev : body.siswa[0].id;
    });
    setExpandedInputSiswaId((prev) => (prev && body.siswa.some((s) => s.id === prev) ? prev : null));
    setExpandedRaportSiswaId((prev) => (prev && body.siswa.some((s) => s.id === prev) ? prev : null));
    setPrintSiswaId((prev) => (prev && body.siswa.some((s) => s.id === prev) ? prev : null));

    // Hydrate any locally persisted unsaved drafts for this class & semester
    const restoredDrafts = readStoredRaportDrafts(body.selectedKelasId, body.selectedTahunId);
    if (Object.keys(restoredDrafts).length > 0) {
      setStudentDrafts((prev) => {
        const next = { ...prev };
        for (const [entryKey, stored] of Object.entries(restoredDrafts)) {
          if (!next[entryKey]) {
            const siswaId = entryKey.split("::")[2] ?? "";
            const serverStatus = body.raportExtras?.[siswaId]?.workflowStatus;
            next[entryKey] =
              serverStatus === "SIAP_CETAK"
                ? { ...stored, workflowStatus: "SIAP_CETAK", raportExtra: { ...stored.raportExtra, workflowStatus: "SIAP_CETAK" } }
                : stored;
          }
        }
        return next;
      });
    }
    // Also sync server SIAP_CETAK status into any existing in-memory draft so teacher updates aren't masked
    setStudentDrafts((prev) => {
      let changed = false;
      const next = { ...prev };
      const prefix = `${body.selectedKelasId}::${body.selectedTahunId}::`;
      for (const [entryKey, existing] of Object.entries(prev)) {
        if (!entryKey.startsWith(prefix)) continue;
        const siswaId = entryKey.slice(prefix.length);
        const serverStatus = body.raportExtras?.[siswaId]?.workflowStatus;
        if (serverStatus === "SIAP_CETAK" && existing.workflowStatus !== "SIAP_CETAK") {
          next[entryKey] = {
            ...existing,
            workflowStatus: "SIAP_CETAK",
            raportExtra: { ...existing.raportExtra, workflowStatus: "SIAP_CETAK" },
          };
          changed = true;
        }
      }
      return changed ? next : prev;
    });
    setError("");
  }, []);

  const loadRaport = useCallback(
    async (kId: string, tId: string, options?: { force?: boolean; silent?: boolean; clearAllCache?: boolean }) => {
      const requestKey = `${kId}::${tId}`;
      if (options?.clearAllCache) {
        raportCacheRef.current.clear();
      } else if (options?.force) {
        raportCacheRef.current.delete(requestKey);
      }

      if (!options?.force) {
        if (lastLoadedKeyRef.current !== null && lastLoadedKeyRef.current === requestKey) {
          return;
        }
        const cached = raportCacheRef.current.get(requestKey);
        if (cached && Date.now() - cached.ts < 15_000) {
          applyRaportPayload(cached.payload, kId, tId);
          setLoading(false);
          return;
        }
      }

      // Batalkan request sebelumnya yang masih berjalan agar tidak menumpuk
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;
      const seq = ++requestSeqRef.current;

      if (!options?.silent) {
        setLoading(true);
      }

      try {
        const params = new URLSearchParams();
        if (kId) params.set("kelasId", kId);
        if (tId) params.set("tahunAjaranId", tId);
        const query = params.toString();
        const res = await fetchWithTimeout(
          `/api/sekolah/raport${query ? `?${query}` : ""}`,
          {
            cache: "no-store",
            signal: controller.signal,
            ...(sandboxRole ? { headers: { "X-Dev-Sandbox-Role": sandboxRole } } : {}),
          },
          20_000,
        );
        const body = (await res.json()) as RaportPayload & { error?: string };
        if (!res.ok) throw new Error(body.error || "Gagal memuat data E-Raport.");
        if (seq !== requestSeqRef.current || controller.signal.aborted) return;

        const now = Date.now();
        const resolvedKey = `${body.selectedKelasId}::${body.selectedTahunId}`;
        raportCacheRef.current.set(resolvedKey, { payload: body, ts: now });
        if (requestKey !== resolvedKey) {
          raportCacheRef.current.set(requestKey, { payload: body, ts: now });
        }

        applyRaportPayload(body, kId, tId);
      } catch (failure) {
        if (seq !== requestSeqRef.current || isCallerAborted(failure, controller.signal)) return;
        setError(describeFetchError(failure, "Data E-Raport belum dapat dimuat."));
      } finally {
        if (seq === requestSeqRef.current && !controller.signal.aborted) {
          setLoading(false);
        }
      }
    },
    [sandboxRole, applyRaportPayload],
  );

  // Satu-satunya effect pemuat saat mount & saat kelas/tahun ajaran berubah
  useEffect(() => {
    void loadRaport(kelasId, tahunId);
  }, [kelasId, tahunId, loadRaport]);

  // Pastikan request aktif dibatalkan saat komponen unmount
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  // Trigger window.print() setelah React selesai merender lembar .print-only untuk siswa yang dituju
  useEffect(() => {
    if (!pendingPrint) return;
    let raf1 = 0;
    let raf2 = 0;
    const handleAfterPrint = () => {
      setPendingPrint(false);
    };
    window.addEventListener("afterprint", handleAfterPrint, { once: true });
    raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        window.print();
        setPendingPrint(false);
      });
    });
    return () => {
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
      window.removeEventListener("afterprint", handleAfterPrint);
    };
  }, [pendingPrint]);

  const effectiveKelasId = data?.selectedKelasId || kelasId;
  const effectiveTahunId = data?.selectedTahunId || tahunId;
  const activeKelasName = data?.kelasList.find((k) => k.id === effectiveKelasId)?.nama ?? "-";
  const activeTahunObj = data?.tahunList.find((t) => t.id === effectiveTahunId) ?? data?.tahunList[0];
  const schoolNpsnKey = data?.kopSurat?.npsn || data?.sekolah?.npsn || "";
  const settingsScopeKey = useMemo(() => {
    if (!activeTahunObj) return "";
    return buildEraporSettingsKey(schoolNpsnKey, activeTahunObj.nama, activeTahunObj.semester);
  }, [schoolNpsnKey, activeTahunObj]);

  const titiMangsa = titiMangsaByYear[effectiveTahunId] ?? "";
  const titiMangsaLocked = Boolean(settingsScopeKey && titiMangsaLockedByScope[settingsScopeKey] && titiMangsa);
  const titiMangsaError = titiMangsaErrors[effectiveTahunId] ?? "";

  const persistScopedSettings = useCallback(
    (overrides?: Partial<EraporScopedSettings>) => {
      const nextTitiMangsa = overrides?.titiMangsa !== undefined ? overrides.titiMangsa : titiMangsa;
      const nextLocked = overrides?.titiMangsaLocked !== undefined ? overrides.titiMangsaLocked : titiMangsaLocked;
      const nextWatermark = overrides?.watermarkMode !== undefined ? overrides.watermarkMode : watermarkMode;
      const nextWmOpacity = overrides?.watermarkOpacity !== undefined ? overrides.watermarkOpacity : watermarkOpacity;
      const nextWmSize = overrides?.watermarkSize !== undefined ? overrides.watermarkSize : watermarkSize;
      const nextPaperSize = overrides?.paperSize !== undefined ? overrides.paperSize : paperSize;
      const nextKop = overrides?.showKopSurat !== undefined ? overrides.showKopSurat : showKopSurat;
      const nextSkk = overrides?.showSkkColumn !== undefined ? overrides.showSkkColumn : showSkkColumn;
      const nextJurusan = overrides?.jurusan !== undefined ? overrides.jurusan : paketCTrack;

      try {
        window.localStorage.setItem("siput_raport_watermark_mode", nextWatermark);
        window.localStorage.setItem("siput_raport_watermark_opacity", String(nextWmOpacity));
        window.localStorage.setItem("siput_raport_watermark_size", String(nextWmSize));
        window.localStorage.setItem("siput_raport_paper_size", nextPaperSize);
        window.localStorage.setItem("siput_raport_show_kop_surat", String(nextKop));
        window.localStorage.setItem("siput_raport_show_skk_column", String(nextSkk));
        savePaketCTrackPreference(nextJurusan);
        if (effectiveTahunId) {
          writeRaportDate(window.localStorage, effectiveTahunId, nextTitiMangsa);
        }
        if (settingsScopeKey) {
          writeScopedEraporSettings(settingsScopeKey, {
            titiMangsa: nextTitiMangsa,
            titiMangsaLocked: Boolean(nextLocked && nextTitiMangsa),
            watermarkMode: nextWatermark,
            watermarkOpacity: nextWmOpacity,
            watermarkSize: nextWmSize,
            paperSize: nextPaperSize,
            showKopSurat: nextKop,
            showSkkColumn: nextSkk,
            jurusan: nextJurusan,
            updatedAt: Date.now(),
          });
        }
        if (effectiveTahunId) {
          setTitiMangsaErrors((prev) => ({ ...prev, [effectiveTahunId]: "" }));
        }
      } catch (failure) {
        console.error("Gagal menyimpan Pengaturan E-Rapor di browser:", failure);
        if (effectiveTahunId) {
          setTitiMangsaErrors((prev) => ({
            ...prev,
            [effectiveTahunId]: "Pengaturan hanya berlaku selama halaman ini terbuka karena penyimpanan browser gagal.",
          }));
        }
      }
    },
    [effectiveTahunId, paketCTrack, paperSize, settingsScopeKey, showKopSurat, showSkkColumn, titiMangsa, titiMangsaLocked, watermarkMode, watermarkOpacity, watermarkSize],
  );

  // Hydrate pengaturan lokal berdasarkan scope key: erapor_settings:${npsn}:${tahunAjaran}:${semester}
  // Tidak pernah menimpa Titi Mangsa yang sudah terkunci saat reload / ganti tab / ganti kelas.
  useEffect(() => {
    if (!effectiveTahunId || !settingsScopeKey) return;
    try {
      const scoped = readScopedEraporSettings(settingsScopeKey);
      if (scoped) {
        setTitiMangsaByYear((prev) => {
          const existing = prev[effectiveTahunId];
          if (existing && titiMangsaLockedByScope[settingsScopeKey]) return prev;
          return { ...prev, [effectiveTahunId]: scoped.titiMangsa };
        });
        setTitiMangsaLockedByScope((prev) => ({
          ...prev,
          [settingsScopeKey]: Boolean(scoped.titiMangsaLocked && scoped.titiMangsa),
        }));
        setWatermarkMode(scoped.watermarkMode);
        setWatermarkOpacity(scoped.watermarkOpacity);
        setWatermarkSize(scoped.watermarkSize);
        setPaperSize(scoped.paperSize);
        setShowKopSurat(scoped.showKopSurat);
        setShowSkkColumn(scoped.showSkkColumn);
        setPaketCTrack(scoped.jurusan);
        return;
      }

      if (data?.defaultPaketCTrack === "IPA" || data?.defaultPaketCTrack === "IPS") {
        setPaketCTrack(data.defaultPaketCTrack);
      }

      if (!Object.prototype.hasOwnProperty.call(titiMangsaByYear, effectiveTahunId)) {
        const legacyDate = readRaportDate(window.localStorage, effectiveTahunId);
        setTitiMangsaByYear((prev) => ({ ...prev, [effectiveTahunId]: legacyDate }));
        if (legacyDate) {
          setTitiMangsaLockedByScope((prev) => ({ ...prev, [settingsScopeKey]: true }));
        }
      }
    } catch (failure) {
      console.error("Gagal membaca Pengaturan E-Rapor dari browser:", failure);
      if (data?.defaultPaketCTrack === "IPA" || data?.defaultPaketCTrack === "IPS") {
        setPaketCTrack(data.defaultPaketCTrack);
      }

      if (!Object.prototype.hasOwnProperty.call(titiMangsaByYear, effectiveTahunId)) {
        setTitiMangsaByYear((prev) => ({ ...prev, [effectiveTahunId]: "" }));
      }
      setTitiMangsaErrors((prev) => ({
        ...prev,
        [effectiveTahunId]: "Pengaturan E-Rapor tidak dapat dibaca dari browser. Pastikan penyimpanan browser tersedia.",
      }));
    }
    // Intentionally keyed on scope/year changes so locked values stay immutable across class/tab switches
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveTahunId, settingsScopeKey]);

  function updateTitiMangsa(value: string, lockOverride?: boolean) {
    if (!effectiveTahunId) return;
    const nextLocked = lockOverride !== undefined ? Boolean(lockOverride && value) : Boolean(value);
    setTitiMangsaByYear((prev) => ({ ...prev, [effectiveTahunId]: value }));
    if (settingsScopeKey) {
      setTitiMangsaLockedByScope((prev) => ({ ...prev, [settingsScopeKey]: nextLocked }));
    }
    persistScopedSettings({ titiMangsa: value, titiMangsaLocked: nextLocked });
    showSettingsToast(
      value
        ? `Titi Mangsa (${formatShortIdDate(value)}) berhasil disimpan & dikunci.`
        : "Titi Mangsa dikosongkan (otomatis tanggal hari ini).",
    );
  }

  function handleResetTitiMangsaToday() {
    const today = getTodayIsoLocal();
    updateTitiMangsa(today, true);
    setNotice(`Titi Mangsa direset ke tanggal hari ini (${formatShortIdDate(today)}) dan dikunci.`);
  }

  // Kunci scroll halaman belakang + sinkronkan ulang pengaturan local-first setiap kali modal dibuka
  useEffect(() => {
    if (!printSettingsOpen || typeof document === "undefined") return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    if (effectiveTahunId && settingsScopeKey) {
      const scoped = readScopedEraporSettings(settingsScopeKey);
      if (scoped) {
        setTitiMangsaByYear((prev) => ({ ...prev, [effectiveTahunId]: scoped.titiMangsa }));
        setTitiMangsaLockedByScope((prev) => ({
          ...prev,
          [settingsScopeKey]: Boolean(scoped.titiMangsaLocked && scoped.titiMangsa),
        }));
        setWatermarkMode(scoped.watermarkMode);
        setWatermarkOpacity(scoped.watermarkOpacity);
        setWatermarkSize(scoped.watermarkSize);
        setPaperSize(scoped.paperSize);
        setShowKopSurat(scoped.showKopSurat);
        setShowSkkColumn(scoped.showSkkColumn);
        setPaketCTrack(scoped.jurusan);
      }
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPrintSettingsOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [printSettingsOpen, effectiveTahunId, settingsScopeKey]);

  const handleSelectWatermarkMode = useCallback(
    (mode: RaportWatermarkMode) => {
      setWatermarkMode(mode);
      persistScopedSettings({ watermarkMode: mode });
      const label = mode === "logo_lembaga" ? "Logo Lembaga" : mode === "tut_wuri" ? "Tut Wuri Handayani" : "Tanpa Watermark";
      showSettingsToast(`Pengaturan Watermark (${label}) berhasil disimpan.`);
    },
    [persistScopedSettings, showSettingsToast],
  );

  const handleSelectPaperSize = useCallback(
    (size: RaportPaperSize) => {
      setPaperSize(size);
      persistScopedSettings({ paperSize: size });
      showSettingsToast(`Ukuran kertas (${size === "f4" ? "F4 / Folio" : "A4"}) berhasil disimpan.`);
    },
    [persistScopedSettings, showSettingsToast],
  );

  const handleChangeWatermarkOpacity = useCallback(
    (val: number) => {
      const clamped = Math.min(15, Math.max(5, Math.round(val)));
      setWatermarkOpacity(clamped);
      persistScopedSettings({ watermarkOpacity: clamped });
      showSettingsToast(`Kontras watermark (${clamped}%) disimpan.`);
    },
    [persistScopedSettings, showSettingsToast],
  );

  const handleChangeWatermarkSize = useCallback(
    (val: number) => {
      const clamped = Math.min(420, Math.max(180, Math.round(val)));
      setWatermarkSize(clamped);
      persistScopedSettings({ watermarkSize: clamped });
      showSettingsToast(`Ukuran watermark (${clamped}px) disimpan.`);
    },
    [persistScopedSettings, showSettingsToast],
  );

  const handleToggleKopSurat = useCallback(
    (next: boolean) => {
      setShowKopSurat(next);
      persistScopedSettings({ showKopSurat: next });
      showSettingsToast(`Pengaturan Kop Surat (${next ? "Tampilkan" : "Tanpa Kop"}) berhasil disimpan.`);
    },
    [persistScopedSettings, showSettingsToast],
  );

  const handleToggleSkkColumn = useCallback(
    (next: boolean) => {
      setShowSkkColumn(next);
      persistScopedSettings({ showSkkColumn: next });
      showSettingsToast(`Pengaturan Kolom Bobot SKK (${next ? "Tampil" : "Disembunyikan"}) berhasil disimpan.`);
    },
    [persistScopedSettings, showSettingsToast],
  );

  const uniqueYearNames = useMemo(() => {
    const names = new Set<string>();
    for (const t of data?.tahunList ?? []) names.add(t.nama);
    return Array.from(names);
  }, [data?.tahunList]);
  const activeYearName = activeTahunObj?.nama ?? uniqueYearNames[0] ?? "";
  const activeSemesterValue: "Ganjil" | "Genap" =
    activeTahunObj?.semester?.toLowerCase() === "genap" ? "Genap" : "Ganjil";

  const activeSiswa = useMemo(
    () => data?.siswa.find((s) => s.id === selectedSiswaId) ?? data?.siswa[0] ?? null,
    [data, selectedSiswaId],
  );

  const activeProgram = detectKesetaraanProgram(activeKelasName, activeSiswa?.jenjang);

  const filteredMapels = useMemo(() => {
    const gradeCountByMapelId = new Map<string, number>();
    for (const row of data?.nilai ?? []) {
      gradeCountByMapelId.set(row.mapelId, (gradeCountByMapelId.get(row.mapelId) ?? 0) + 1);
    }
    return filterItemsByKesetaraanTrack(
      data?.mapel ?? [],
      (m) => m.nama,
      activeKelasName,
      paketCTrack,
      activeSiswa?.jenjang,
      { scoreItem: (m) => gradeCountByMapelId.get(m.id) ?? 0 },
    );
  }, [data?.mapel, data?.nilai, activeKelasName, paketCTrack, activeSiswa?.jenjang]);

  const filteredSiswaList = useMemo(() => {
    const all = data?.siswa ?? [];
    const keyword = studentSearch.trim().toLowerCase();
    if (!keyword) return all;
    return all.filter(
      (s) => s.nama.toLowerCase().includes(keyword) || (s.nisn || "").toLowerCase().includes(keyword),
    );
  }, [data?.siswa, studentSearch]);

  const serverDraftByStudentId = useMemo(() => {
    const map = new Map<string, StudentRaportDraft>();
    if (!data) return map;
    for (const s of data.siswa) {
      map.set(s.id, buildServerDraftForStudent(s, data));
    }
    return map;
  }, [data]);

  const getStudentDraft = useCallback(
    (siswa: RaportSiswaItem): StudentRaportDraft => {
      const entryKey = raportDraftEntryKey(effectiveKelasId, effectiveTahunId, siswa.id);
      const localDraft = studentDrafts[entryKey];
      if (localDraft) return localDraft;
      const serverDraft = serverDraftByStudentId.get(siswa.id);
      if (serverDraft) return serverDraft;
      return {
        inlineGrades: {},
        catatanWali: DEFAULT_CATATAN_WALI,
        statusKenaikan: "NAIK_KELAS",
        raportExtra: createEmptyRaportExtra(),
        workflowStatus: "DRAFT",
        dirty: false,
        updatedAt: 0,
      };
    },
    [effectiveKelasId, effectiveTahunId, studentDrafts, serverDraftByStudentId],
  );

  const updateStudentDraft = useCallback(
    (siswa: RaportSiswaItem, updater: (prev: StudentRaportDraft) => StudentRaportDraft) => {
      if (!effectiveKelasId || !effectiveTahunId) return;
      const entryKey = raportDraftEntryKey(effectiveKelasId, effectiveTahunId, siswa.id);
      setStudentDrafts((prev) => {
        const base =
          prev[entryKey] ??
          serverDraftByStudentId.get(siswa.id) ?? {
            inlineGrades: {},
            catatanWali: DEFAULT_CATATAN_WALI,
            statusKenaikan: "NAIK_KELAS",
            raportExtra: createEmptyRaportExtra(),
            workflowStatus: "DRAFT" as RaportWorkflowStatus,
            dirty: false,
            updatedAt: 0,
          };
        const updated: StudentRaportDraft = {
          ...updater(base),
          dirty: true,
          updatedAt: Date.now(),
        };
        const nextAll = { ...prev, [entryKey]: updated };
        writeStoredRaportDrafts(effectiveKelasId, effectiveTahunId, nextAll);
        return nextAll;
      });
    },
    [effectiveKelasId, effectiveTahunId, serverDraftByStudentId],
  );

  const clearStudentLocalDraft = useCallback(
    (siswaId: string) => {
      if (!effectiveKelasId || !effectiveTahunId) return;
      const entryKey = raportDraftEntryKey(effectiveKelasId, effectiveTahunId, siswaId);
      setStudentDrafts((prev) => {
        if (!(entryKey in prev)) return prev;
        const nextAll = { ...prev };
        delete nextAll[entryKey];
        writeStoredRaportDrafts(effectiveKelasId, effectiveTahunId, nextAll);
        return nextAll;
      });
    },
    [effectiveKelasId, effectiveTahunId],
  );

  const getEffectiveAttendance = useCallback(
    (siswaId: string, draft: StudentRaportDraft): { sakit: number; izin: number; alpa: number; isManual: boolean } => {
      const auto = data?.attendanceRecap?.[siswaId] ?? { sakit: 0, izin: 0, alpa: 0, hadir: 0 };
      const override = draft.raportExtra.ketidakhadiran;
      const isManual = Boolean(
        override && (override.sakit !== null || override.izin !== null || override.alpa !== null),
      );
      return {
        sakit: override?.sakit ?? auto.sakit,
        izin: override?.izin ?? auto.izin,
        alpa: override?.alpa ?? auto.alpa,
        isManual,
      };
    },
    [data?.attendanceRecap],
  );

  const buildStudentPreviewData = useCallback(
    (siswa: RaportSiswaItem) => {
      const draft = getStudentDraft(siswa);
      const serverByMapel = new Map(
        (data?.nilai ?? []).filter((n) => n.siswaId === siswa.id).map((n) => [n.mapelId, n]),
      );
      const scores: RaportPreviewMapelRow[] = filteredMapels.map((m) => {
        const serverRow = serverByMapel.get(m.id);
        const parsedServer = parseRaportCompetencyNote(serverRow?.catatanKompetensi, serverRow?.sumberNilai);
        const cell = draft.inlineGrades[m.id];
        if (draft.dirty && cell) {
          const live = computeLiveFinalScore(cell);
          return {
            mapel: m,
            nilaiMandiri: live.nilaiMandiri,
            nilaiSimulasi: live.nilaiSimulasi,
            nilaiAkhir: live.nilaiAkhir,
            catatan: cell.catatan.trim() || null,
            sumberNilai: (parsedServer.isTransferLeger ? "pindahan" : "raport") as RaportScoreSource,
          };
        }
        return {
          mapel: m,
          nilaiMandiri: serverRow?.nilaiMandiri ?? null,
          nilaiSimulasi: serverRow?.nilaiSimulasi ?? null,
          nilaiAkhir: serverRow?.nilaiAkhir ?? null,
          catatan: parsedServer.cleanNote,
          sumberNilai: (parsedServer.isTransferLeger ? "pindahan" : "raport") as RaportScoreSource,
        };
      });
      const kelompokUmumScores = scores.filter((row) => !isPemberdayaanKeterampilanMapel(row.mapel.nama));
      const kelompokKeterampilanScores = scores.filter((row) => isPemberdayaanKeterampilanMapel(row.mapel.nama));
      const totalSkk = scores.reduce((sum, row) => sum + (row.mapel.skk || 0), 0);
      const filledScores = scores.filter((row) => row.nilaiAkhir !== null);
      const hasTransferScoresInSemester = filledScores.some((row) => row.sumberNilai === "pindahan");
      const isAllTransferSemester =
        filledScores.length > 0 && filledScores.every((row) => row.sumberNilai === "pindahan");
      const catatanObj = data?.catatan.find((c) => c.siswaId === siswa.id) ?? null;
      const isPublished = Boolean(catatanObj?.raportDiterbitkan);
      const attendance = getEffectiveAttendance(siswa.id, draft);
      const phaseInfo = detectKurikulumMerdekaPhase(activeKelasName, siswa.jenjang);
      const programDisplayLabel =
        detectKesetaraanProgram(activeKelasName, siswa.jenjang) === "PAKET_C"
          ? `${phaseInfo.program} · Jurusan ${paketCTrack}`
          : phaseInfo.program;

      return {
        draft,
        scores,
        kelompokUmumScores,
        kelompokKeterampilanScores,
        totalSkk,
        filledCount: filledScores.length,
        hasTransferScoresInSemester,
        isAllTransferSemester,
        isPublished,
        attendance,
        phaseInfo,
        programDisplayLabel,
      };
    },
    [data?.nilai, data?.catatan, filteredMapels, getStudentDraft, getEffectiveAttendance, activeKelasName, paketCTrack],
  );

  // Ringkasan ringan per siswa untuk baris tabel (tanpa merender konten pratinjau penuh)
  const studentRowSummaries = useMemo(() => {
    const summaryMap = new Map<
      string,
      {
        workflowStatus: RaportWorkflowStatus;
        dirty: boolean;
        filledCount: number;
        totalMapel: number;
        isPublished: boolean;
        isAllTransfer: boolean;
        attendance: { sakit: number; izin: number; alpa: number; isManual: boolean };
      }
    >();
    if (!data) return summaryMap;
    const totalMapel = filteredMapels.length;
    const mapelIds = new Set(filteredMapels.map((m) => m.id));
    const catatanBySiswa = new Map(data.catatan.map((c) => [c.siswaId, c]));
    const nilaiBySiswa = new Map<string, Array<(typeof data.nilai)[number]>>();
    for (const row of data.nilai) {
      if (!mapelIds.has(row.mapelId)) continue;
      const list = nilaiBySiswa.get(row.siswaId) ?? [];
      list.push(row);
      nilaiBySiswa.set(row.siswaId, list);
    }

    for (const s of data.siswa) {
      const draft = getStudentDraft(s);
      const serverRows = nilaiBySiswa.get(s.id) ?? [];
      let filledCount = 0;
      let transferCount = 0;
      if (draft.dirty) {
        for (const m of filteredMapels) {
          const live = computeLiveFinalScore(draft.inlineGrades[m.id]);
          if (live.nilaiAkhir !== null) filledCount += 1;
        }
        transferCount = serverRows.filter(
          (n) => parseRaportCompetencyNote(n.catatanKompetensi, n.sumberNilai).isTransferLeger,
        ).length;
      } else {
        filledCount = serverRows.length;
        transferCount = serverRows.filter(
          (n) => parseRaportCompetencyNote(n.catatanKompetensi, n.sumberNilai).isTransferLeger,
        ).length;
      }
      const isPublished = Boolean(catatanBySiswa.get(s.id)?.raportDiterbitkan);
      const attendance = getEffectiveAttendance(s.id, draft);
      summaryMap.set(s.id, {
        workflowStatus: draft.workflowStatus,
        dirty: draft.dirty,
        filledCount,
        totalMapel,
        isPublished,
        isAllTransfer: filledCount > 0 && transferCount === filledCount,
        attendance,
      });
    }
    return summaryMap;
  }, [data, filteredMapels, getStudentDraft, getEffectiveAttendance]);

  const classWorkflowStats = useMemo(() => {
    let readyCount = 0;
    let draftCount = 0;
    let dirtyCount = 0;
    for (const info of studentRowSummaries.values()) {
      if (info.workflowStatus === "SIAP_CETAK") readyCount += 1;
      else draftCount += 1;
      if (info.dirty) dirtyCount += 1;
    }
    return { readyCount, draftCount, dirtyCount, total: studentRowSummaries.size };
  }, [studentRowSummaries]);

  async function handleCreateTahunAjaran(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !newYearName.trim()) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await fetchWithTimeout("/api/sekolah/raport/tahun-ajaran", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(sandboxRole ? { "X-Dev-Sandbox-Role": sandboxRole } : {}),
        },
        body: JSON.stringify({ nama: newYearName.trim(), semester: newYearSemester }),
      });
      const body = (await res.json().catch(() => null)) as {
        tahunAjaran?: { id: string; nama: string; semester: string };
        message?: string;
        error?: string;
      } | null;
      if (!res.ok) throw new Error(body?.error || "Gagal menambahkan tahun ajaran.");
      setAddYearOpen(false);
      setNotice(body?.message || "Tahun ajaran berhasil ditambahkan.");
      const nextYearId = body?.tahunAjaran?.id ?? tahunId;
      setTahunId(nextYearId);
      await loadRaport(kelasId, nextYearId, { force: true, silent: true, clearAllCache: true });
    } catch (failure) {
      setError(describeFetchError(failure, "Tahun ajaran belum dapat ditambahkan."));
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteTahunAjaran() {
    if (busy || !activeYearName) return;
    if (!window.confirm(`Hapus tahun ajaran ${activeYearName} (Ganjil & Genap) beserta nilai rapor pada tahun ajaran tersebut?`)) {
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await fetchWithTimeout(
        `/api/sekolah/raport/tahun-ajaran?nama=${encodeURIComponent(activeYearName)}&force=true`,
        {
          method: "DELETE",
          headers: sandboxRole ? { "X-Dev-Sandbox-Role": sandboxRole } : undefined,
        },
      );
      const body = (await res.json().catch(() => null)) as { message?: string; error?: string } | null;
      if (!res.ok) throw new Error(body?.error || "Tahun ajaran belum dapat dihapus.");
      setNotice(body?.message || `Tahun ajaran ${activeYearName} berhasil dihapus.`);
      setTahunId("");
      await loadRaport(kelasId, "", { force: true, silent: true, clearAllCache: true });
    } catch (failure) {
      setError(describeFetchError(failure, "Tahun ajaran belum dapat dihapus."));
    } finally {
      setBusy(false);
    }
  }

  async function saveStudentRaport(siswa: RaportSiswaItem, targetStatus: RaportWorkflowStatus) {
    if (busy) return;
    const draft = getStudentDraft(siswa);
    setBusy(true);
    setSavingStudentId(siswa.id);
    setError("");
    setNotice("");
    try {
      const entries = filteredMapels.map((m) => {
        const row = draft.inlineGrades[m.id] ?? { mandiri: "", simulasi: "", catatan: "" };
        return {
          mapelId: m.id,
          nilaiMandiri: row.mandiri.trim() === "" ? null : Number(row.mandiri),
          nilaiSimulasi: row.simulasi.trim() === "" ? null : Number(row.simulasi),
          catatanKompetensi: row.catatan.trim() || null,
        };
      });
      const res = await fetchWithTimeout(
        "/api/sekolah/raport/nilai-batch",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(sandboxRole ? { "X-Dev-Sandbox-Role": sandboxRole } : {}),
          },
          body: JSON.stringify({
            siswaId: siswa.id,
            kelasId: effectiveKelasId,
            tahunAjaranId: effectiveTahunId || undefined,
            entries,
            catatanWali: draft.catatanWali,
            statusKenaikan: draft.statusKenaikan,
            workflowStatus: targetStatus,
            raportExtra: {
              p5: draft.raportExtra.p5,
              ekstrakurikuler: draft.raportExtra.ekstrakurikuler,
              prestasi: draft.raportExtra.prestasi,
              workflowStatus: targetStatus,
              ketidakhadiran: draft.raportExtra.ketidakhadiran ?? { sakit: null, izin: null, alpa: null },
            },
          }),
        },
        30_000,
      );
      const body = (await res.json().catch(() => null)) as { message?: string; error?: string } | null;
      if (!res.ok) throw new Error(body?.error || "Gagal menyimpan data rapor.");

      clearStudentLocalDraft(siswa.id);
      invalidateTranscriptCache();
      setSelectedSiswaId(siswa.id);
      setNotice(
        body?.message ||
          (targetStatus === "SIAP_CETAK"
            ? `Rapor ${siswa.nama} berhasil disimpan dan ditandai Siap Cetak.`
            : `Draf rapor ${siswa.nama} berhasil disimpan.`),
      );
      await loadRaport(effectiveKelasId, effectiveTahunId, { force: true, silent: true, clearAllCache: true });
      setExpandedInputSiswaId((prev) => (prev === siswa.id ? null : prev));
    } catch (failure) {
      setError(describeFetchError(failure, "Data rapor belum dapat disimpan."));
    } finally {
      setBusy(false);
      setSavingStudentId(null);
    }
  }

  async function switchSemesterSourceMode(siswaId: string, targetMode: "raport" | "pindahan") {
    if (!effectiveTahunId || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await fetchWithTimeout("/api/sekolah/raport/sumber-nilai", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(sandboxRole ? { "X-Dev-Sandbox-Role": sandboxRole } : {}),
        },
        body: JSON.stringify({
          siswaId,
          tahunAjaranId: effectiveTahunId,
          sourceMode: targetMode,
        }),
      });
      const body = (await res.json().catch(() => null)) as { message?: string; error?: string } | null;
      if (!res.ok) throw new Error(body?.error || "Gagal memperbarui sumber nilai semester.");
      setNotice(body?.message || "Sumber nilai semester berhasil diperbarui.");
      await loadRaport(effectiveKelasId, effectiveTahunId, { force: true, silent: true });
    } catch (failure) {
      setError(describeFetchError(failure, "Sumber nilai semester belum dapat diperbarui."));
    } finally {
      setBusy(false);
    }
  }

  async function togglePublishRaport(diterbitkan: boolean, publishAllInClass = false, targetSiswaId?: string) {
    const resolvedSiswaId = targetSiswaId ?? activeSiswa?.id;
    if (!effectiveKelasId || !effectiveTahunId || (!resolvedSiswaId && !publishAllInClass) || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await fetchWithTimeout("/api/sekolah/raport/publish", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(sandboxRole ? { "X-Dev-Sandbox-Role": sandboxRole } : {}),
        },
        body: JSON.stringify({
          tahunAjaranId: effectiveTahunId,
          kelasId: effectiveKelasId,
          siswaId: resolvedSiswaId,
          publishAllInClass,
          diterbitkan,
        }),
      });
      const body = (await res.json().catch(() => null)) as { message?: string; error?: string } | null;
      if (!res.ok) throw new Error(body?.error || "Gagal memperbarui status terbit raport.");
      setNotice(body?.message || (diterbitkan ? "Raport Digital diterbitkan." : "Terbitan Raport Digital ditarik."));
      await loadRaport(effectiveKelasId, effectiveTahunId, { force: true, silent: true });
    } catch (failure) {
      setError(describeFetchError(failure, "Status terbit Raport Digital belum dapat diperbarui."));
    } finally {
      setBusy(false);
    }
  }

  async function syncGradesFromTasksAndCbt() {
    if (busy || !effectiveKelasId || !effectiveTahunId) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await fetchWithTimeout("/api/sekolah/raport/sinkron-otomatis", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(sandboxRole ? { "X-Dev-Sandbox-Role": sandboxRole } : {}),
        },
        body: JSON.stringify({ kelasId: effectiveKelasId, tahunAjaranId: effectiveTahunId }),
      });
      const body = (await res.json().catch(() => null)) as { message?: string; error?: string } | null;
      if (!res.ok) throw new Error(body?.error || "Gagal menyinkronkan nilai otomatis.");
      setNotice(body?.message || "Sinkronisasi nilai selesai.");
      const draftPrefix = `${effectiveKelasId}::${effectiveTahunId}::`;
      setStudentDrafts((prev) => {
        const next: Record<string, StudentRaportDraft> = {};
        for (const [k, v] of Object.entries(prev)) {
          if (!k.startsWith(draftPrefix)) next[k] = v;
        }
        return next;
      });
      writeStoredRaportDrafts(effectiveKelasId, effectiveTahunId, {});
      invalidateTranscriptCache();
      await loadRaport(effectiveKelasId, effectiveTahunId, { force: true, silent: true });
    } catch (failure) {
      setError(describeFetchError(failure, "Sinkronisasi nilai otomatis gagal."));
    } finally {
      setBusy(false);
    }
  }

  async function selectYearAndSemester(targetNama: string, targetSemester: "Ganjil" | "Genap") {
    if (!targetNama) return;
    const match = data?.tahunList.find(
      (t) => t.nama === targetNama && t.semester.toLowerCase() === targetSemester.toLowerCase(),
    );
    if (match) {
      setTahunId(match.id);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await fetchWithTimeout("/api/sekolah/raport/tahun-ajaran", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(sandboxRole ? { "X-Dev-Sandbox-Role": sandboxRole } : {}),
        },
        body: JSON.stringify({ nama: targetNama, semester: targetSemester, createPair: true }),
      });
      const body = (await res.json().catch(() => null)) as {
        tahunAjaran?: { id: string };
        error?: string;
      } | null;
      if (!res.ok || !body?.tahunAjaran?.id) {
        throw new Error(body?.error || "Semester belum dapat disiapkan.");
      }
      setTahunId(body.tahunAjaran.id);
      await loadRaport(effectiveKelasId, body.tahunAjaran.id, { force: true, silent: true, clearAllCache: true });
    } catch (failure) {
      setError(describeFetchError(failure, "Gagal berpindah semester."));
    } finally {
      setBusy(false);
    }
  }

  function handleSelectPaketCTrack(next: PaketCTrack) {
    setPaketCTrack(next);
    persistScopedSettings({ jurusan: next });
    showSettingsToast(`Pengaturan Jurusan Paket C (${next}) berhasil disimpan.`);
  }

  async function seedStandardSubjects() {
    if (busy) return;
    const programLabel =
      activeProgram === "PAKET_C"
        ? `Paket C ${paketCTrack}`
        : activeProgram === "PAKET_B"
          ? "Paket B"
          : activeProgram === "PAKET_A"
            ? "Paket A"
            : "Kesetaraan";
    const ok = await confirm(
      `Muat daftar mata pelajaran standar ${programLabel} ke kurikulum lembaga? Mapel yang sudah ada tidak akan dihapus, hanya menambahkan mapel standar yang belum tersedia.`,
    );
    if (!ok) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const jenjang = activeProgram === "UNKNOWN" ? "PAKET_C" : activeProgram;
      const res = await fetchWithTimeout("/api/sekolah/raport/seed-mapel-kesetaraan", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(sandboxRole ? { "X-Dev-Sandbox-Role": sandboxRole } : {}),
        },
        body: JSON.stringify({ jenjang, jurusan: paketCTrack }),
      });
      const body = (await res.json().catch(() => null)) as { message?: string; error?: string } | null;
      if (!res.ok) throw new Error(body?.error || "Gagal memuat mapel standar.");
      setNotice(body?.message || "Mapel standar berhasil dimuat.");
      await loadRaport(effectiveKelasId, effectiveTahunId, { force: true, silent: true });
    } catch (failure) {
      setError(describeFetchError(failure, "Mapel standar belum dapat dimuat."));
    } finally {
      setBusy(false);
    }
  }

  function handlePrintStudent(siswaId: string) {
    setSelectedSiswaId(siswaId);
    setPrintSiswaId(siswaId);
    setPendingPrint(true);
  }

  function toggleInputRow(siswa: RaportSiswaItem) {
    setSelectedSiswaId(siswa.id);
    setExpandedInputSiswaId((prev) => (prev === siswa.id ? null : siswa.id));
  }

  function toggleRaportPreviewRow(siswa: RaportSiswaItem) {
    setSelectedSiswaId(siswa.id);
    setPrintSiswaId(siswa.id);
    setExpandedRaportSiswaId((prev) => (prev === siswa.id ? null : siswa.id));
  }

  function openStudentInInputTab(siswaId: string) {
    setSelectedSiswaId(siswaId);
    setExpandedInputSiswaId(siswaId);
    setRaportSubTab("input");
  }

  function openStudentInRaportTab(siswaId: string) {
    setSelectedSiswaId(siswaId);
    setExpandedRaportSiswaId(siswaId);
    setPrintSiswaId(siswaId);
    setRaportSubTab("raport");
  }

  const phaseInfo = detectKurikulumMerdekaPhase(activeKelasName, activeSiswa?.jenjang);

  // Tentukan satu siswa target untuk kontainer .print-only agar cetak tetap bersih & ringan
  const printTargetSiswa = useMemo(() => {
    if (!data || raportSubTab !== "raport") return null;
    const targetId = printSiswaId ?? expandedRaportSiswaId ?? activeSiswa?.id ?? data.siswa[0]?.id ?? null;
    if (!targetId) return null;
    return data.siswa.find((s) => s.id === targetId) ?? null;
  }, [data, raportSubTab, printSiswaId, expandedRaportSiswaId, activeSiswa]);

  const printTargetPreview = useMemo(
    () => (printTargetSiswa ? buildStudentPreviewData(printTargetSiswa) : null),
    [printTargetSiswa, buildStudentPreviewData],
  );

  // Helper pembaruan draf per siswa pada panel collapse Tab Input
  function updateGradeField(siswa: RaportSiswaItem, mapelId: string, field: keyof InlineGradeCell, value: string) {
    updateStudentDraft(siswa, (prev) => ({
      ...prev,
      inlineGrades: {
        ...prev.inlineGrades,
        [mapelId]: {
          ...(prev.inlineGrades[mapelId] ?? { mandiri: "", simulasi: "", catatan: "" }),
          [field]: value,
        },
      },
    }));
  }

  function updateAttendanceField(siswa: RaportSiswaItem, field: "sakit" | "izin" | "alpa", rawValue: string) {
    const trimmed = rawValue.trim();
    const parsed = trimmed === "" ? null : Math.max(0, Math.min(366, Math.round(Number(trimmed))));
    if (trimmed !== "" && !Number.isFinite(parsed)) return;
    updateStudentDraft(siswa, (prev) => {
      const current = prev.raportExtra.ketidakhadiran ?? { sakit: null, izin: null, alpa: null };
      const nextAttendance: RaportAttendanceOverride = { ...current, [field]: parsed };
      const hasAny = nextAttendance.sakit !== null || nextAttendance.izin !== null || nextAttendance.alpa !== null;
      return {
        ...prev,
        raportExtra: {
          ...prev.raportExtra,
          ketidakhadiran: hasAny ? nextAttendance : undefined,
        },
      };
    });
  }

  function resetAttendanceToAuto(siswa: RaportSiswaItem) {
    updateStudentDraft(siswa, (prev) => ({
      ...prev,
      raportExtra: {
        ...prev.raportExtra,
        ketidakhadiran: undefined,
      },
    }));
  }

  function addP5ItemForStudent(siswa: RaportSiswaItem) {
    updateStudentDraft(siswa, (prev) => {
      const usedKeys = new Set(prev.raportExtra.p5.items.map((item) => item.dimensi));
      const nextDim = P5_DIMENSION_OPTIONS.find((d) => !usedKeys.has(d.key)) ?? P5_DIMENSION_OPTIONS[0];
      const newItem: RaportP5Item = {
        id: `p5-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        dimensi: nextDim.key,
        judulProjek: prev.raportExtra.p5.judulTemaUtama,
        tingkatCapaian: "BSH",
        deskripsi: buildP5DimensionNarrative({
          dimensi: nextDim.key,
          judulProjek: prev.raportExtra.p5.judulTemaUtama,
          tingkatCapaian: "BSH",
        }),
      };
      return {
        ...prev,
        raportExtra: {
          ...prev.raportExtra,
          p5: { ...prev.raportExtra.p5, items: [...prev.raportExtra.p5.items, newItem] },
        },
      };
    });
  }

  function updateP5ItemForStudent(
    siswa: RaportSiswaItem,
    id: string,
    patch: Partial<RaportP5Item>,
    regenerateNarrative = false,
  ) {
    updateStudentDraft(siswa, (prev) => ({
      ...prev,
      raportExtra: {
        ...prev.raportExtra,
        p5: {
          ...prev.raportExtra.p5,
          items: prev.raportExtra.p5.items.map((item) => {
            if (item.id !== id) return item;
            const next = { ...item, ...patch };
            if (regenerateNarrative) {
              next.deskripsi = buildP5DimensionNarrative({
                dimensi: next.dimensi,
                judulProjek: next.judulProjek || prev.raportExtra.p5.judulTemaUtama,
                tingkatCapaian: next.tingkatCapaian,
              });
            }
            return next;
          }),
        },
      },
    }));
  }

  function removeP5ItemForStudent(siswa: RaportSiswaItem, id: string) {
    updateStudentDraft(siswa, (prev) => ({
      ...prev,
      raportExtra: {
        ...prev.raportExtra,
        p5: {
          ...prev.raportExtra.p5,
          items: prev.raportExtra.p5.items.filter((item) => item.id !== id),
        },
      },
    }));
  }

  function regenerateP5ProcessNoteForStudent(siswa: RaportSiswaItem) {
    updateStudentDraft(siswa, (prev) => {
      const overall = computeOverallP5Level(prev.raportExtra.p5.items.map((item) => item.tingkatCapaian));
      const generated = buildP5ProcessNote({
        tingkatKeseluruhan: overall,
        judulProjek: prev.raportExtra.p5.judulTemaUtama || prev.raportExtra.p5.items[0]?.judulProjek,
      });
      return {
        ...prev,
        raportExtra: {
          ...prev.raportExtra,
          p5: { ...prev.raportExtra.p5, catatanProses: generated },
        },
      };
    });
  }

  function addEkskulItemForStudent(siswa: RaportSiswaItem) {
    updateStudentDraft(siswa, (prev) => {
      const newItem: RaportEkskulItem = {
        id: `eks-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        kegiatan: "",
        predikat: "Baik",
        keterangan: "",
      };
      return {
        ...prev,
        raportExtra: {
          ...prev.raportExtra,
          ekstrakurikuler: [...prev.raportExtra.ekstrakurikuler, newItem],
        },
      };
    });
  }

  function updateEkskulItemForStudent(
    siswa: RaportSiswaItem,
    id: string,
    patch: Partial<RaportEkskulItem>,
    regenerateNote = false,
  ) {
    updateStudentDraft(siswa, (prev) => ({
      ...prev,
      raportExtra: {
        ...prev.raportExtra,
        ekstrakurikuler: prev.raportExtra.ekstrakurikuler.map((item) => {
          if (item.id !== id) return item;
          const next = { ...item, ...patch };
          if (regenerateNote) {
            next.keterangan = buildEkskulDescription({
              kegiatan: next.kegiatan,
              predikat: next.predikat,
            });
          }
          return next;
        }),
      },
    }));
  }

  function removeEkskulItemForStudent(siswa: RaportSiswaItem, id: string) {
    updateStudentDraft(siswa, (prev) => ({
      ...prev,
      raportExtra: {
        ...prev.raportExtra,
        ekstrakurikuler: prev.raportExtra.ekstrakurikuler.filter((item) => item.id !== id),
      },
    }));
  }

  function addPrestasiItemForStudent(siswa: RaportSiswaItem) {
    updateStudentDraft(siswa, (prev) => {
      const newItem: RaportPrestasiItem = {
        id: `prs-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        jenis: "",
        keterangan: "",
      };
      return {
        ...prev,
        raportExtra: {
          ...prev.raportExtra,
          prestasi: [...prev.raportExtra.prestasi, newItem],
        },
      };
    });
  }

  function updatePrestasiItemForStudent(siswa: RaportSiswaItem, id: string, patch: Partial<RaportPrestasiItem>) {
    updateStudentDraft(siswa, (prev) => ({
      ...prev,
      raportExtra: {
        ...prev.raportExtra,
        prestasi: prev.raportExtra.prestasi.map((item) => (item.id === id ? { ...item, ...patch } : item)),
      },
    }));
  }

  function removePrestasiItemForStudent(siswa: RaportSiswaItem, id: string) {
    updateStudentDraft(siswa, (prev) => ({
      ...prev,
      raportExtra: {
        ...prev.raportExtra,
        prestasi: prev.raportExtra.prestasi.filter((item) => item.id !== id),
      },
    }));
  }

  return (
    <section className="dashboard-glass space-y-6 rounded-2xl p-6">
      <div className="no-print space-y-6">
        <DashboardHero
          eyebrow="Evaluasi & Rapor Kesetaraan · Kurikulum Merdeka"
          title="E-Raport & Leger Semester"
          description="Kelola input nilai per warga belajar, simpan draf atau tandai siap cetak, serta pratinjau dan cetak E-Raport maupun Leger semester dalam satu alur terpadu."
          action={
            raportSubTab === "input" ? (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy || !effectiveKelasId || !effectiveTahunId}
                  onClick={() => void syncGradesFromTasksAndCbt()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-extrabold text-white shadow-xs transition hover:bg-emerald-500 disabled:opacity-50"
                >
                  <CheckCircle2 size={15} />
                  {busy && !savingStudentId ? "Menyinkronkan..." : "Sinkron Nilai Tugas & CBT"}
                </button>
                <button
                  type="button"
                  disabled={!data?.siswa.length}
                  onClick={() => setRaportSubTab("raport")}
                  className="dashboard-hero-action"
                >
                  <Printer size={16} />
                  Tab Raport Digital →
                </button>
              </div>
            ) : raportSubTab === "raport" ? (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy || !effectiveTahunId || !effectiveKelasId || !data?.siswa.length}
                  onClick={() => void togglePublishRaport(true, true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-extrabold text-white shadow-xs transition hover:bg-emerald-500 disabled:opacity-50"
                >
                  <CheckCircle2 size={15} />
                  Terbitkan 1 Kelas
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (printTargetSiswa) handlePrintStudent(printTargetSiswa.id);
                  }}
                  disabled={!printTargetSiswa}
                  className="dashboard-hero-action"
                >
                  <Printer size={16} />
                  Cetak / PDF E-Raport
                </button>
              </div>
            ) : undefined
          }
        />

        <div className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl p-1.5 ${panelClass(isDark)}`}>
          <div className="flex flex-wrap gap-2">
            {([
              { id: "input" as const, label: "Input Nilai" },
              { id: "raport" as const, label: "Raport Digital" },
              { id: "leger" as const, label: "Leger Raport" },
            ]).map((tab) => (
              <button
                key={tab.id}
                type="button"
                aria-pressed={raportSubTab === tab.id}
                onClick={() => setRaportSubTab(tab.id)}
                className={`rounded-xl px-4 py-2 text-xs font-extrabold transition ${
                  raportSubTab === tab.id
                    ? isDark
                      ? "bg-amber-400 text-slate-950"
                      : "bg-sky-700 text-white shadow-xs"
                    : isDark
                      ? "text-slate-300 hover:bg-slate-800"
                      : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          {data && (raportSubTab === "input" || raportSubTab === "raport") && (
            <div className="flex flex-wrap items-center gap-2 px-2 text-[11px] font-bold">
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-emerald-800">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                Siap Cetak: {classWorkflowStats.readyCount}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-amber-900">
                <span className="h-2 w-2 rounded-full bg-amber-400" />
                Simpan Draf: {classWorkflowStats.draftCount}
              </span>
              {classWorkflowStats.dirtyCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded-lg border border-sky-300 bg-sky-50 px-2.5 py-1 text-sky-900">
                  {classWorkflowStats.dirtyCount} draf lokal belum disimpan
                </span>
              )}
            </div>
          )}
        </div>

        {error && <p role="alert" className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">{error}</p>}
        {notice && <p role="status" className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">{notice}</p>}

        <div className={`space-y-2.5 rounded-2xl p-3.5 sm:p-4 ${panelClass(isDark)}`}>
          <div className={`grid items-end gap-3 ${raportSubTab === "input" || raportSubTab === "raport" ? "sm:grid-cols-2 lg:grid-cols-[1fr_0.8fr_1.1fr_1.1fr_auto]" : "sm:grid-cols-2 lg:grid-cols-[1fr_0.8fr_1.2fr_auto]"}`}>
            <div className="block text-xs font-bold">
              <div className="flex items-center justify-between gap-2">
                <span>Tahun Ajaran</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setAddYearOpen(true)}
                    title="Tambah Tahun Ajaran"
                    aria-label="Tambah Tahun Ajaran"
                    className="inline-flex h-5 w-5 items-center justify-center rounded-md border border-sky-300 bg-sky-50 text-sky-800 hover:bg-sky-100"
                  >
                    <Plus size={12} />
                  </button>
                  {activeYearName && uniqueYearNames.length > 1 && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDeleteTahunAjaran()}
                      title={`Hapus Tahun Ajaran ${activeYearName}`}
                      aria-label={`Hapus Tahun Ajaran ${activeYearName}`}
                      className="inline-flex h-5 w-5 items-center justify-center rounded-md border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                    >
                      <Trash2 size={11} />
                    </button>
                  )}
                </div>
              </div>
              <select
                aria-label="Tahun Ajaran"
                value={activeYearName}
                onChange={(e) => void selectYearAndSemester(e.target.value, activeSemesterValue)}
                className={inputClass(isDark)}
              >
                {uniqueYearNames.map((nama) => (
                  <option key={nama} value={nama}>{nama}</option>
                ))}
              </select>
            </div>
            <label className="block text-xs font-bold">
              Semester
              <select
                aria-label="Semester"
                value={activeSemesterValue}
                onChange={(e) => void selectYearAndSemester(activeYearName, e.target.value as "Ganjil" | "Genap")}
                className={inputClass(isDark)}
              >
                <option value="Ganjil">Ganjil</option>
                <option value="Genap">Genap</option>
              </select>
            </label>
            <label className="block text-xs font-bold">
              Kelas / Rombel
              <select value={effectiveKelasId} onChange={(e) => setKelasId(e.target.value)} className={inputClass(isDark)}>
                {data?.kelasList.map((k) => <option key={k.id} value={k.id}>{k.nama}</option>)}
              </select>
            </label>
            {(raportSubTab === "input" || raportSubTab === "raport") && (
              <label className="block text-xs font-bold">
                Cari Warga Belajar
                <div className="relative mt-1">
                  <Search size={14} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder="Nama atau NISN..."
                    className={
                      isDark
                        ? "w-full rounded-xl border border-slate-700 bg-slate-950/75 py-2.5 pr-3 pl-9 text-sm text-white placeholder:text-slate-400"
                        : "glass-input w-full rounded-xl py-2.5 pr-3 pl-9 text-sm text-slate-900"
                    }
                  />
                </div>
              </label>
            )}
            <div className="flex flex-col items-stretch justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setPrintSettingsOpen(true)}
                className={`inline-flex items-center justify-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-extrabold shadow-xs transition cursor-pointer whitespace-nowrap ${
                  isDark
                    ? "border-amber-400/50 bg-slate-800 text-amber-200 hover:bg-slate-700"
                    : "border-sky-300 bg-sky-50 text-sky-900 hover:bg-sky-100"
                }`}
              >
                <SlidersHorizontal size={14} />
                Pengaturan Cetak
              </button>
            </div>
          </div>

          {/* Badge Ringkas Status Pengaturan Aktif */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <button
              type="button"
              onClick={() => setPrintSettingsOpen(true)}
              className={`inline-flex flex-wrap items-center gap-1.5 rounded-lg border px-2.5 py-1 font-semibold transition cursor-pointer ${
                isDark
                  ? "border-slate-700 bg-slate-900/70 text-slate-300 hover:border-slate-500"
                  : "border-slate-200 bg-slate-50 text-slate-700 hover:border-sky-300"
              }`}
              title="Klik untuk membuka Pengaturan Cetak"
            >
              <span>{titiMangsa ? formatShortIdDate(titiMangsa) : "Tgl Hari Ini"}</span>
              <span className="text-slate-400">·</span>
              <span>{paperSize === "f4" ? "F4" : "A4"}</span>
              <span className="text-slate-400">·</span>
              <span>
                {watermarkMode === "logo_lembaga" ? "Logo" : watermarkMode === "tut_wuri" ? "Tut Wuri" : "Tanpa WM"}
              </span>
              {!showKopSurat && (
                <>
                  <span className="text-slate-400">·</span>
                  <span>Tanpa Kop</span>
                </>
              )}
              {!showSkkColumn && (
                <>
                  <span className="text-slate-400">·</span>
                  <span>Tanpa SKK</span>
                </>
              )}
              {activeProgram === "PAKET_C" && (
                <>
                  <span className="text-slate-400">·</span>
                  <span>{paketCTrack}</span>
                </>
              )}
              <span className="text-slate-400">·</span>
              <span className={`inline-flex items-center gap-1 font-bold ${titiMangsaLocked ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-300"}`}>
                {titiMangsaLocked ? <Lock size={11} /> : <Unlock size={11} />}
                {titiMangsaLocked ? "Terkunci" : "Otomatis"}
              </span>
            </button>
            {titiMangsaError && (
              <span role="alert" className="font-semibold text-rose-700">
                {titiMangsaError}
              </span>
            )}
          </div>
        </div>

        {/* ============================================================
            TAB INPUT: TABEL DAFTAR SISWA + INLINE COLLAPSE FORM INPUT
            ============================================================ */}
        {raportSubTab === "input" &&
          (loading && !data ? (
            <CardGridSkeleton count={2} columns={2} />
          ) : !data || data.siswa.length === 0 ? (
            <EmptyState
              title="Belum ada warga belajar di kelas terpilih"
              description="Pastikan kelas memiliki warga belajar aktif melalui menu Penempatan / Kenaikan Kelas."
            />
          ) : (
            <div className={`overflow-hidden rounded-2xl ${panelClass(isDark)}`}>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 px-5 py-3.5">
                <div>
                  <h3 className="flex items-center gap-2 text-sm font-extrabold">
                    <Award size={17} className="text-sky-600" />
                    Daftar Warga Belajar — Input Rapor ({filteredSiswaList.length} siswa)
                  </h3>
                  <p className={`mt-0.5 text-xs ${isDark ? "text-slate-400" : "text-slate-600"}`}>
                    Klik tombol <strong>Input Rapor</strong> di sebelah kanan tiap baris untuk membuka form input tepat di bawah siswa terkait.
                  </p>
                </div>
                <span className={`text-xs font-semibold ${isDark ? "text-slate-400" : "text-slate-500"}`}>
                  Kelas {activeKelasName} · {activeTahunObj ? `${activeTahunObj.nama} (${activeTahunObj.semester})` : "-"}
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[740px] border-collapse text-left text-xs">
                  <thead>
                    <tr className={isDark ? "border-b border-slate-700 bg-slate-800/80 text-slate-200" : "border-b border-slate-200 bg-slate-50 font-extrabold text-slate-800"}>
                      <th className="w-12 px-4 py-3 text-center">No</th>
                      <th className="px-4 py-3">Nama Warga Belajar / NISN</th>
                      <th className="w-36 px-3 py-3 text-center">Nilai Terisi</th>
                      <th className="w-40 px-3 py-3 text-center">Kehadiran (S/I/A)</th>
                      <th className="w-36 px-3 py-3 text-center">Status Rapor</th>
                      <th className="w-44 px-4 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className={isDark ? "divide-y divide-slate-800" : "divide-y divide-slate-200/80"}>
                    {filteredSiswaList.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-xs text-slate-500">
                          Tidak ada warga belajar yang cocok dengan pencarian &ldquo;{studentSearch}&rdquo;.
                        </td>
                      </tr>
                    ) : (
                      filteredSiswaList.map((siswa, idx) => {
                        const summary = studentRowSummaries.get(siswa.id);
                        const isExpanded = expandedInputSiswaId === siswa.id;
                        const isReady = summary?.workflowStatus === "SIAP_CETAK";
                        const isDirty = Boolean(summary?.dirty);
                        const isSavingThis = savingStudentId === siswa.id;

                        return (
                          <Fragment key={siswa.id}>
                            <tr
                              className={`transition ${
                                isExpanded
                                  ? isDark
                                    ? "bg-sky-950/45"
                                    : "bg-sky-50/90"
                                  : isDark
                                    ? "hover:bg-slate-800/40"
                                    : "hover:bg-slate-50/90"
                              }`}
                            >
                              <td className="px-4 py-3 text-center font-bold tabular-nums">{idx + 1}</td>
                              <td className="px-4 py-3">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-sm font-bold">{siswa.nama}</span>
                                  {isDirty && (
                                    <span className="rounded-md border border-sky-300 bg-sky-50 px-1.5 py-0.5 text-[10px] font-extrabold text-sky-900">
                                      Draf lokal
                                    </span>
                                  )}
                                </div>
                                <p className={`mt-0.5 font-mono text-[11px] ${isDark ? "text-slate-400" : "text-slate-500"}`}>
                                  NISN: {siswa.nisn || "-"}
                                </p>
                              </td>
                              <td className="px-3 py-3 text-center tabular-nums">
                                <span className="font-extrabold">{summary?.filledCount ?? 0}</span>
                                <span className={isDark ? "text-slate-400" : "text-slate-500"}>
                                  {" "}
                                  / {summary?.totalMapel ?? filteredMapels.length} mapel
                                </span>
                              </td>
                              <td className="px-3 py-3 text-center font-mono text-[11px] tabular-nums">
                                S:{summary?.attendance.sakit ?? 0} · I:{summary?.attendance.izin ?? 0} · A:{summary?.attendance.alpa ?? 0}
                              </td>
                              <td className="px-3 py-3 text-center">
                                <span
                                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-extrabold ${
                                    isReady
                                      ? "border border-emerald-300 bg-emerald-100 text-emerald-900"
                                      : "border border-amber-300 bg-amber-100 text-amber-950"
                                  }`}
                                >
                                  <span className={`h-1.5 w-1.5 rounded-full ${isReady ? "bg-emerald-600" : "bg-amber-500"}`} />
                                  {isReady ? "Siap Cetak" : "Simpan Draf"}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-right">
                                <button
                                  type="button"
                                  aria-expanded={isExpanded}
                                  onClick={() => toggleInputRow(siswa)}
                                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition ${
                                    isExpanded
                                      ? "border border-sky-600 bg-sky-700 text-white shadow-xs hover:bg-sky-600"
                                      : isDark
                                        ? "border border-sky-400/50 bg-sky-900/50 text-sky-100 hover:bg-sky-800/70"
                                        : "border border-sky-300 bg-sky-50 text-sky-900 hover:bg-sky-100"
                                  }`}
                                >
                                  <Pencil size={13} />
                                  {isExpanded ? "Tutup Form" : "Input Rapor"}
                                  {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                                </button>
                              </td>
                            </tr>

                            {isExpanded && (() => {
                              const draft = getStudentDraft(siswa);
                              const effectiveAttendance = getEffectiveAttendance(siswa.id, draft);
                              const autoRecap = data.attendanceRecap?.[siswa.id] ?? { sakit: 0, izin: 0, alpa: 0, hadir: 0 };
                              const umumMapels = filteredMapels.filter((m) => !isPemberdayaanKeterampilanMapel(m.nama));
                              const keterampilanMapels = filteredMapels.filter((m) => isPemberdayaanKeterampilanMapel(m.nama));

                              return (
                                <tr className={isDark ? "bg-slate-950/70" : "bg-slate-50/90"}>
                                  <td colSpan={6} className="border-t border-sky-200/80 p-4 sm:p-5">
                                    <div className="space-y-5">
                                      {/* Header Panel Collapse Input Rapor */}
                                      <div className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 ${isDark ? "border-slate-700 bg-slate-900/90" : "border-sky-200 bg-white"}`}>
                                        <div>
                                          <div className="flex flex-wrap items-center gap-2">
                                            <h4 className="text-sm font-extrabold">
                                              Form Input Rapor — {siswa.nama}
                                            </h4>
                                            <span
                                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                                                draft.workflowStatus === "SIAP_CETAK"
                                                  ? "border border-emerald-300 bg-emerald-100 text-emerald-900"
                                                  : "border border-amber-300 bg-amber-100 text-amber-950"
                                              }`}
                                            >
                                              {draft.workflowStatus === "SIAP_CETAK" ? "Status: Siap Cetak" : "Status: Simpan Draf"}
                                            </span>
                                            {draft.dirty && (
                                              <span className="rounded-full border border-sky-300 bg-sky-50 px-2.5 py-0.5 text-[11px] font-bold text-sky-900">
                                                Perubahan belum disimpan ke server
                                              </span>
                                            )}
                                          </div>
                                          <p className={`mt-0.5 text-xs ${isDark ? "text-slate-400" : "text-slate-600"}`}>
                                            Draf input tersimpan otomatis per siswa saat pindah baris atau pindah tab. Gunakan tombol <strong>Simpan Draf</strong> (sedang dikerjakan) atau <strong>Siap Cetak</strong> (selesai).
                                          </p>
                                        </div>
                                        <div className="flex flex-wrap items-center gap-2">
                                          {draft.dirty && (
                                            <button
                                              type="button"
                                              disabled={busy}
                                              onClick={() => clearStudentLocalDraft(siswa.id)}
                                              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                                            >
                                              Reset Perubahan
                                            </button>
                                          )}
                                          <button
                                            type="button"
                                            disabled={busy}
                                            onClick={() => void saveStudentRaport(siswa, "DRAFT")}
                                            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/70 bg-amber-400 px-3.5 py-2 text-xs font-extrabold text-slate-950 shadow-xs transition hover:bg-amber-300 disabled:opacity-50"
                                          >
                                            <Save size={14} />
                                            {isSavingThis ? "Menyimpan..." : "Simpan Draf"}
                                          </button>
                                          <button
                                            type="button"
                                            disabled={busy}
                                            onClick={() => void saveStudentRaport(siswa, "SIAP_CETAK")}
                                            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-extrabold text-white shadow-xs transition hover:bg-emerald-500 disabled:opacity-50"
                                          >
                                            <CheckCircle2 size={14} />
                                            {isSavingThis ? "Menyimpan..." : "Siap Cetak"}
                                          </button>
                                        </div>
                                      </div>

                                      {/* Dasar Regulasi */}
                                      <div className="rounded-xl border border-sky-200 bg-sky-50/90 px-4 py-3 text-xs leading-relaxed text-sky-950">
                                        <p className="font-extrabold text-sky-900">
                                          Dasar Regulasi Narasi Capaian Kompetensi E-Raport:
                                        </p>
                                        <p className="mt-1">
                                          Format dan narasi otomatis Capaian Kompetensi disusun mengacu pada{" "}
                                          <strong>Permendikbudristek No. 21 Tahun 2022</strong> (Standar Penilaian Pendidikan),{" "}
                                          <strong>Permendikbudristek No. 12 Tahun 2024</strong> (Kurikulum Pendidikan Kesetaraan), serta{" "}
                                          <strong>Panduan Pembelajaran dan Asesmen (PPA) BSKAP Kemendikbudristek</strong> berbasis KKTP. Jika kolom Deskripsi dikosongkan, narasi otomatis terisi saat pratinjau &amp; cetak.
                                        </p>
                                      </div>

                                      {/* Tabel Input Nilai Per Mapel */}
                                      <div className="overflow-x-auto rounded-xl border border-slate-300 bg-white/95">
                                        <table className="w-full min-w-[760px] border-collapse text-left text-xs text-slate-900">
                                          <thead>
                                            <tr className="bg-slate-100 font-extrabold text-slate-900">
                                              <th className="w-10 border border-slate-300 px-2 py-2 text-center">No</th>
                                              <th className="w-56 border border-slate-300 px-3 py-2">Mata Pelajaran</th>
                                              <th className="w-14 border border-slate-300 px-2 py-2 text-center">SKK</th>
                                              <th className="w-24 border border-slate-300 px-2 py-2 text-center">Mandiri</th>
                                              <th className="w-24 border border-slate-300 px-2 py-2 text-center">Simulasi/CBT</th>
                                              <th className="w-20 border border-slate-300 px-2 py-2 text-center">Nilai Akhir</th>
                                              <th className="border border-slate-300 px-3 py-2">Capaian Kompetensi (Opsional)</th>
                                            </tr>
                                          </thead>
                                          <tbody>
                                            {[
                                              {
                                                label: "A. Kelompok Mata Pelajaran Umum",
                                                rows: umumMapels.length > 0 ? umumMapels : filteredMapels,
                                              },
                                              ...(keterampilanMapels.length > 0
                                                ? [{ label: "B. Kelompok Pemberdayaan dan Keterampilan (Integrasi P5)", rows: keterampilanMapels }]
                                                : []),
                                            ].map((section) => (
                                              <Fragment key={section.label}>
                                                <tr className="bg-slate-50 font-bold text-slate-900">
                                                  <td colSpan={7} className="border border-slate-300 px-3 py-1.5 text-[11px] uppercase tracking-wide">
                                                    {section.label}
                                                  </td>
                                                </tr>
                                                {section.rows.map((mapel, mapelIdx) => {
                                                  const cell = draft.inlineGrades[mapel.id] ?? { mandiri: "", simulasi: "", catatan: "" };
                                                  const { nilaiAkhir: liveAkhir } = computeLiveFinalScore(cell);
                                                  return (
                                                    <tr key={mapel.id}>
                                                      <td className="border border-slate-300 px-2 py-1.5 text-center tabular-nums">{mapelIdx + 1}</td>
                                                      <td className="border border-slate-300 px-3 py-1.5 font-semibold">
                                                        {mapel.nama}
                                                        <span className="ml-1.5 text-[10px] font-normal text-slate-500">(KKM {mapel.kkm})</span>
                                                      </td>
                                                      <td className="border border-slate-300 px-2 py-1.5 text-center tabular-nums">{mapel.skk}</td>
                                                      <td className="border border-slate-300 px-1.5 py-1 text-center">
                                                        <input
                                                          type="number"
                                                          min={0}
                                                          max={100}
                                                          aria-label={`Nilai Mandiri ${mapel.nama} ${siswa.nama}`}
                                                          value={cell.mandiri}
                                                          onChange={(e) => updateGradeField(siswa, mapel.id, "mandiri", e.target.value)}
                                                          placeholder="-"
                                                          className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-center text-xs font-semibold tabular-nums text-slate-900 focus:border-sky-600 focus:outline-none"
                                                        />
                                                      </td>
                                                      <td className="border border-slate-300 px-1.5 py-1 text-center">
                                                        <input
                                                          type="number"
                                                          min={0}
                                                          max={100}
                                                          aria-label={`Nilai Simulasi ${mapel.nama} ${siswa.nama}`}
                                                          value={cell.simulasi}
                                                          onChange={(e) => updateGradeField(siswa, mapel.id, "simulasi", e.target.value)}
                                                          placeholder="-"
                                                          className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-center text-xs font-semibold tabular-nums text-slate-900 focus:border-sky-600 focus:outline-none"
                                                        />
                                                      </td>
                                                      <td className="border border-slate-300 px-2 py-1.5 text-center text-sm font-extrabold tabular-nums text-sky-800">
                                                        {liveAkhir !== null ? liveAkhir : "-"}
                                                      </td>
                                                      <td className="border border-slate-300 px-2 py-1">
                                                        <input
                                                          type="text"
                                                          aria-label={`Deskripsi ${mapel.nama} ${siswa.nama}`}
                                                          value={cell.catatan}
                                                          onChange={(e) => updateGradeField(siswa, mapel.id, "catatan", e.target.value)}
                                                          placeholder="Kosongkan untuk narasi KKTP otomatis..."
                                                          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-800 focus:border-sky-600 focus:outline-none"
                                                        />
                                                      </td>
                                                    </tr>
                                                  );
                                                })}
                                              </Fragment>
                                            ))}
                                          </tbody>
                                        </table>
                                      </div>

                                      {/* Info Pemisahan Biodata */}
                                      <div className={`rounded-xl border px-4 py-2.5 text-xs ${isDark ? "border-sky-500/30 bg-sky-950/30 text-sky-200" : "border-sky-200 bg-sky-50/80 text-sky-900"}`}>
                                        <strong>Biodata Lengkap, Pas Foto &amp; Riwayat Mutasi</strong> dikelola di <strong>Data Siswa → tombol Biodata</strong>.
                                      </div>

                                      {/* Capaian Projek / Karakter (P5) */}
                                      <div className={`space-y-4 rounded-xl border p-4 ${isDark ? "border-slate-700 bg-slate-900/80" : "border-slate-200 bg-white"}`}>
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                          <div>
                                            <h5 className="flex items-center gap-2 text-sm font-extrabold">
                                              <Sparkles size={16} className="text-amber-500" />
                                              Capaian Projek / Karakter (P5 / Pemberdayaan &amp; Keterampilan)
                                            </h5>
                                            <p className={`mt-0.5 text-xs ${isDark ? "text-slate-400" : "text-slate-600"}`}>
                                              Pilih Dimensi/Elemen P5 dan Tingkat Capaian (MB, SB, BSH, SAB) untuk menghasilkan narasi otomatis.
                                            </p>
                                          </div>
                                          <button
                                            type="button"
                                            onClick={() => addP5ItemForStudent(siswa)}
                                            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-extrabold text-amber-900 hover:bg-amber-100"
                                          >
                                            <Plus size={14} />
                                            Tambah Dimensi P5
                                          </button>
                                        </div>

                                        <label className="block text-xs font-bold">
                                          Judul / Tema Projek Utama Semester Ini (Opsional)
                                          <input
                                            type="text"
                                            value={draft.raportExtra.p5.judulTemaUtama}
                                            onChange={(e) =>
                                              updateStudentDraft(siswa, (prev) => ({
                                                ...prev,
                                                raportExtra: {
                                                  ...prev.raportExtra,
                                                  p5: { ...prev.raportExtra.p5, judulTemaUtama: e.target.value },
                                                },
                                              }))
                                            }
                                            placeholder="Contoh: Kewirausahaan Produk Lokal Berkelanjutan / Gaya Hidup Berkelanjutan"
                                            className={inputClass(isDark)}
                                          />
                                        </label>

                                        {draft.raportExtra.p5.items.length === 0 ? (
                                          <div className={`rounded-xl border border-dashed p-3.5 text-xs ${isDark ? "border-slate-700 text-slate-400" : "border-slate-300 bg-slate-50/70 text-slate-600"}`}>
                                            Belum ada dimensi projek P5 yang ditambahkan untuk semester ini.
                                          </div>
                                        ) : (
                                          <div className="space-y-3">
                                            {draft.raportExtra.p5.items.map((item, p5Idx) => (
                                              <div
                                                key={item.id}
                                                className={`space-y-2.5 rounded-xl border p-3.5 ${isDark ? "border-slate-700 bg-slate-950/60" : "border-slate-200 bg-slate-50/80"}`}
                                              >
                                                <div className="flex flex-wrap items-center justify-between gap-2">
                                                  <span className="text-xs font-extrabold text-amber-700">Dimensi Projek #{p5Idx + 1}</span>
                                                  <div className="flex flex-wrap items-center gap-2">
                                                    <button
                                                      type="button"
                                                      onClick={() => updateP5ItemForStudent(siswa, item.id, {}, true)}
                                                      className="inline-flex items-center gap-1 rounded-lg border border-sky-300 bg-sky-50 px-2.5 py-1 text-[11px] font-bold text-sky-900 hover:bg-sky-100"
                                                    >
                                                      <RefreshCw size={11} />
                                                      Generate Narasi Otomatis
                                                    </button>
                                                    <button
                                                      type="button"
                                                      onClick={() => removeP5ItemForStudent(siswa, item.id)}
                                                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-50"
                                                    >
                                                      <Trash2 size={11} />
                                                      Hapus
                                                    </button>
                                                  </div>
                                                </div>
                                                <div className="grid gap-3 md:grid-cols-3">
                                                  <label className="block text-xs font-bold">
                                                    Dimensi / Elemen P5
                                                    <select
                                                      value={item.dimensi}
                                                      onChange={(e) => updateP5ItemForStudent(siswa, item.id, { dimensi: e.target.value }, true)}
                                                      className={inputClass(isDark)}
                                                    >
                                                      {P5_DIMENSION_OPTIONS.map((opt) => (
                                                        <option key={opt.key} value={opt.key}>
                                                          {opt.label}
                                                        </option>
                                                      ))}
                                                    </select>
                                                  </label>
                                                  <label className="block text-xs font-bold">
                                                    Judul / Sub-Tema Projek
                                                    <input
                                                      type="text"
                                                      value={item.judulProjek}
                                                      onChange={(e) => updateP5ItemForStudent(siswa, item.id, { judulProjek: e.target.value })}
                                                      placeholder={draft.raportExtra.p5.judulTemaUtama || "Judul projek spesifik"}
                                                      className={inputClass(isDark)}
                                                    />
                                                  </label>
                                                  <label className="block text-xs font-bold">
                                                    Tingkat Capaian
                                                    <select
                                                      value={item.tingkatCapaian}
                                                      onChange={(e) =>
                                                        updateP5ItemForStudent(
                                                          siswa,
                                                          item.id,
                                                          { tingkatCapaian: e.target.value as P5AchievementLevel },
                                                          true,
                                                        )
                                                      }
                                                      className={inputClass(isDark)}
                                                    >
                                                      {P5_LEVEL_OPTIONS.map((lvl) => (
                                                        <option key={lvl.code} value={lvl.code}>
                                                          {lvl.label}
                                                        </option>
                                                      ))}
                                                    </select>
                                                  </label>
                                                </div>
                                                <label className="block text-xs font-bold">
                                                  Deskripsi Capaian (Otomatis / Dapat Diedit Manual)
                                                  <textarea
                                                    rows={2}
                                                    value={item.deskripsi}
                                                    onChange={(e) => updateP5ItemForStudent(siswa, item.id, { deskripsi: e.target.value })}
                                                    placeholder="Kosongkan untuk mengisi narasi otomatis sesuai dimensi & tingkat capaian..."
                                                    className={inputClass(isDark)}
                                                  />
                                                </label>
                                              </div>
                                            ))}
                                          </div>
                                        )}

                                        <div className="space-y-1.5">
                                          <div className="flex flex-wrap items-center justify-between gap-2">
                                            <label className="text-xs font-bold">Catatan Umum Projek (Catatan Proses)</label>
                                            <button
                                              type="button"
                                              onClick={() => regenerateP5ProcessNoteForStudent(siswa)}
                                              className="inline-flex items-center gap-1 rounded-lg border border-sky-300 bg-sky-50 px-2.5 py-1 text-[11px] font-bold text-sky-900 hover:bg-sky-100"
                                            >
                                              <Sparkles size={11} />
                                              Generate Catatan Proses Otomatis
                                            </button>
                                          </div>
                                          <textarea
                                            rows={2}
                                            value={draft.raportExtra.p5.catatanProses}
                                            onChange={(e) =>
                                              updateStudentDraft(siswa, (prev) => ({
                                                ...prev,
                                                raportExtra: {
                                                  ...prev.raportExtra,
                                                  p5: { ...prev.raportExtra.p5, catatanProses: e.target.value },
                                                },
                                              }))
                                            }
                                            placeholder="Kosongkan untuk template otomatis sesuai predikat keseluruhan dimensi P5..."
                                            className={inputClass(isDark)}
                                          />
                                        </div>
                                      </div>

                                      {/* Ekstrakurikuler & Prestasi */}
                                      <div className={`space-y-4 rounded-xl border p-4 ${isDark ? "border-slate-700 bg-slate-900/80" : "border-slate-200 bg-white"}`}>
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                          <h5 className="flex items-center gap-2 text-sm font-extrabold">
                                            <Layers size={16} className="text-emerald-600" />
                                            Kegiatan Ekstrakurikuler / Pengembangan Diri &amp; Prestasi
                                          </h5>
                                          <div className="flex flex-wrap gap-2">
                                            <button
                                              type="button"
                                              onClick={() => addEkskulItemForStudent(siswa)}
                                              className="inline-flex items-center gap-1 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-extrabold text-emerald-900 hover:bg-emerald-100"
                                            >
                                              <Plus size={14} />
                                              Tambah Ekskul
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => addPrestasiItemForStudent(siswa)}
                                              className="inline-flex items-center gap-1 rounded-xl border border-sky-300 bg-sky-50 px-3 py-1.5 text-xs font-extrabold text-sky-900 hover:bg-sky-100"
                                            >
                                              <Plus size={14} />
                                              Tambah Prestasi
                                            </button>
                                          </div>
                                        </div>

                                        <div className="grid gap-4 lg:grid-cols-2">
                                          <div className="space-y-2.5">
                                            <p className="text-xs font-extrabold uppercase tracking-wide text-emerald-700">
                                              1. Ekstrakurikuler / Pengembangan Diri
                                            </p>
                                            {draft.raportExtra.ekstrakurikuler.length === 0 ? (
                                              <p className={`rounded-xl border border-dashed p-3 text-xs ${isDark ? "border-slate-700 text-slate-400" : "border-slate-300 bg-slate-50/70 text-slate-600"}`}>
                                                Belum ada kegiatan ekstrakurikuler tercatat.
                                              </p>
                                            ) : (
                                              draft.raportExtra.ekstrakurikuler.map((item) => (
                                                <div
                                                  key={item.id}
                                                  className={`space-y-2 rounded-xl border p-3 ${isDark ? "border-slate-700 bg-slate-950/60" : "border-slate-200 bg-slate-50/80"}`}
                                                >
                                                  <div className="grid gap-2 sm:grid-cols-3">
                                                    <input
                                                      type="text"
                                                      value={item.kegiatan}
                                                      onChange={(e) => updateEkskulItemForStudent(siswa, item.id, { kegiatan: e.target.value })}
                                                      placeholder="Nama kegiatan (misal: Pramuka)"
                                                      className={`sm:col-span-2 ${inputClass(isDark)}`}
                                                    />
                                                    <select
                                                      value={item.predikat}
                                                      onChange={(e) => updateEkskulItemForStudent(siswa, item.id, { predikat: e.target.value }, true)}
                                                      className={inputClass(isDark)}
                                                    >
                                                      {EKSKUL_PREDIKAT_OPTIONS.map((pred) => (
                                                        <option key={pred} value={pred}>
                                                          {pred}
                                                        </option>
                                                      ))}
                                                    </select>
                                                  </div>
                                                  <textarea
                                                    rows={2}
                                                    value={item.keterangan}
                                                    onChange={(e) => updateEkskulItemForStudent(siswa, item.id, { keterangan: e.target.value })}
                                                    placeholder="Kosongkan untuk deskripsi otomatis berdasarkan predikat..."
                                                    className={inputClass(isDark)}
                                                  />
                                                  <div className="flex justify-end gap-2">
                                                    <button
                                                      type="button"
                                                      onClick={() => updateEkskulItemForStudent(siswa, item.id, {}, true)}
                                                      className="inline-flex items-center gap-1 rounded-lg border border-sky-300 bg-sky-50 px-2 py-1 text-[11px] font-bold text-sky-900 hover:bg-sky-100"
                                                    >
                                                      <RefreshCw size={11} />
                                                      Isi Template
                                                    </button>
                                                    <button
                                                      type="button"
                                                      onClick={() => removeEkskulItemForStudent(siswa, item.id)}
                                                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-50"
                                                    >
                                                      <Trash2 size={11} />
                                                      Hapus
                                                    </button>
                                                  </div>
                                                </div>
                                              ))
                                            )}
                                          </div>

                                          <div className="space-y-2.5">
                                            <p className="text-xs font-extrabold uppercase tracking-wide text-sky-700">
                                              2. Prestasi yang Diraih
                                            </p>
                                            {draft.raportExtra.prestasi.length === 0 ? (
                                              <p className={`rounded-xl border border-dashed p-3 text-xs ${isDark ? "border-slate-700 text-slate-400" : "border-slate-300 bg-slate-50/70 text-slate-600"}`}>
                                                Belum ada catatan prestasi.
                                              </p>
                                            ) : (
                                              draft.raportExtra.prestasi.map((item) => (
                                                <div
                                                  key={item.id}
                                                  className={`space-y-2 rounded-xl border p-3 ${isDark ? "border-slate-700 bg-slate-950/60" : "border-slate-200 bg-slate-50/80"}`}
                                                >
                                                  <input
                                                    type="text"
                                                    value={item.jenis}
                                                    onChange={(e) => updatePrestasiItemForStudent(siswa, item.id, { jenis: e.target.value })}
                                                    placeholder="Jenis / Nama Prestasi (misal: Juara 2 Lomba Keterampilan PKBM)"
                                                    className={inputClass(isDark)}
                                                  />
                                                  <input
                                                    type="text"
                                                    value={item.keterangan}
                                                    onChange={(e) => updatePrestasiItemForStudent(siswa, item.id, { keterangan: e.target.value })}
                                                    placeholder="Keterangan / Tingkat (misal: Tingkat Kabupaten, Tahun 2026)"
                                                    className={inputClass(isDark)}
                                                  />
                                                  <div className="flex justify-end">
                                                    <button
                                                      type="button"
                                                      onClick={() => removePrestasiItemForStudent(siswa, item.id)}
                                                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-50"
                                                    >
                                                      <Trash2 size={11} />
                                                      Hapus
                                                    </button>
                                                  </div>
                                                </div>
                                              ))
                                            )}
                                          </div>
                                        </div>
                                      </div>

                                      {/* Rekap Ketidakhadiran (Sakit/Izin/Alpa) + Catatan Wali Kelas */}
                                      <div className="grid gap-4 lg:grid-cols-3">
                                        <div className={`space-y-3 rounded-xl border p-4 ${isDark ? "border-slate-700 bg-slate-900/80" : "border-slate-200 bg-white"}`}>
                                          <div className="flex items-center justify-between gap-2">
                                            <h5 className="text-sm font-extrabold">Rekap Ketidakhadiran</h5>
                                            {effectiveAttendance.isManual && (
                                              <button
                                                type="button"
                                                onClick={() => resetAttendanceToAuto(siswa)}
                                                className="inline-flex items-center gap-1 rounded-lg border border-sky-300 bg-sky-50 px-2 py-1 text-[11px] font-bold text-sky-900 hover:bg-sky-100"
                                              >
                                                <RefreshCw size={11} />
                                                Gunakan Absensi
                                              </button>
                                            )}
                                          </div>
                                          <p className={`text-[11px] ${isDark ? "text-slate-400" : "text-slate-500"}`}>
                                            Rekap otomatis absensi semester ini: <strong>S: {autoRecap.sakit}</strong> · <strong>I: {autoRecap.izin}</strong> · <strong>A: {autoRecap.alpa}</strong> hari.
                                          </p>
                                          <div className="grid grid-cols-3 gap-2">
                                            <label className="block text-xs font-bold">
                                              Sakit
                                              <input
                                                type="number"
                                                min={0}
                                                max={366}
                                                value={draft.raportExtra.ketidakhadiran?.sakit ?? autoRecap.sakit}
                                                onChange={(e) => updateAttendanceField(siswa, "sakit", e.target.value)}
                                                className={inputClass(isDark)}
                                              />
                                            </label>
                                            <label className="block text-xs font-bold">
                                              Izin
                                              <input
                                                type="number"
                                                min={0}
                                                max={366}
                                                value={draft.raportExtra.ketidakhadiran?.izin ?? autoRecap.izin}
                                                onChange={(e) => updateAttendanceField(siswa, "izin", e.target.value)}
                                                className={inputClass(isDark)}
                                              />
                                            </label>
                                            <label className="block text-xs font-bold">
                                              Alpa
                                              <input
                                                type="number"
                                                min={0}
                                                max={366}
                                                value={draft.raportExtra.ketidakhadiran?.alpa ?? autoRecap.alpa}
                                                onChange={(e) => updateAttendanceField(siswa, "alpa", e.target.value)}
                                                className={inputClass(isDark)}
                                              />
                                            </label>
                                          </div>
                                        </div>

                                        <div className={`space-y-3 rounded-xl border p-4 lg:col-span-2 ${isDark ? "border-slate-700 bg-slate-900/80" : "border-slate-200 bg-white"}`}>
                                          <h5 className="flex items-center gap-2 text-sm font-extrabold">
                                            <UserCheck size={16} className="text-emerald-600" />
                                            Catatan Wali Kelas &amp; Keputusan Semester
                                          </h5>
                                          <div className="grid gap-3 md:grid-cols-3">
                                            <label className="block text-xs font-bold">
                                              Status Kenaikan / Kelulusan
                                              <select
                                                value={draft.statusKenaikan}
                                                onChange={(e) =>
                                                  updateStudentDraft(siswa, (prev) => ({
                                                    ...prev,
                                                    statusKenaikan: e.target.value,
                                                  }))
                                                }
                                                className={inputClass(isDark)}
                                              >
                                                <option value="PROSES">Proses Penilaian Semester</option>
                                                <option value="NAIK_KELAS">Naik ke Tingkat Berikutnya</option>
                                                <option value="LULUS">Lulus Pendidikan Kesetaraan</option>
                                                <option value="TINGGAL_KELAS">Perlu Pengulangan Modul</option>
                                              </select>
                                            </label>
                                            <label className="block text-xs font-bold md:col-span-2">
                                              Catatan Wali Kelas / Tutor Pembimbing
                                              <textarea
                                                rows={2}
                                                value={draft.catatanWali}
                                                onChange={(e) =>
                                                  updateStudentDraft(siswa, (prev) => ({
                                                    ...prev,
                                                    catatanWali: e.target.value,
                                                  }))
                                                }
                                                className={inputClass(isDark)}
                                              />
                                            </label>
                                          </div>
                                        </div>
                                      </div>

                                      {/* Footer Action Bar Collapse Input */}
                                      <div className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 ${isDark ? "border-slate-700 bg-slate-900/90" : "border-slate-200 bg-white"}`}>
                                        <button
                                          type="button"
                                          onClick={() => openStudentInRaportTab(siswa.id)}
                                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                                        >
                                          <Eye size={14} />
                                          Pratinjau di Tab Rapor →
                                        </button>
                                        <div className="flex flex-wrap items-center gap-2">
                                          <button
                                            type="button"
                                            disabled={busy}
                                            onClick={() => void saveStudentRaport(siswa, "DRAFT")}
                                            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/70 bg-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950 shadow-xs transition hover:bg-amber-300 disabled:opacity-50"
                                          >
                                            <Save size={14} />
                                            {isSavingThis ? "Menyimpan..." : "Simpan Draf"}
                                          </button>
                                          <button
                                            type="button"
                                            disabled={busy}
                                            onClick={() => void saveStudentRaport(siswa, "SIAP_CETAK")}
                                            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white shadow-xs transition hover:bg-emerald-500 disabled:opacity-50"
                                          >
                                            <CheckCircle2 size={14} />
                                            {isSavingThis ? "Menyimpan..." : "Siap Cetak"}
                                          </button>
                                        </div>
                                      </div>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })()}
                          </Fragment>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ))}

        {/* ============================================================
            TAB RAPOR: TABEL SISWA + TOMBOL KUNING/HIJAU + EXPANDABLE PRATINJAU
            ============================================================ */}
        {raportSubTab === "raport" &&
          (loading && !data ? (
            <CardGridSkeleton count={2} columns={2} />
          ) : !data || data.siswa.length === 0 ? (
            <EmptyState
              title="Belum ada warga belajar di kelas terpilih"
              description="Pastikan kelas memiliki warga belajar aktif melalui menu Penempatan / Kenaikan Kelas."
            />
          ) : (
            <div className={`overflow-hidden rounded-2xl ${panelClass(isDark)}`}>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 px-5 py-3.5">
                <div>
                  <h3 className="flex items-center gap-2 text-sm font-extrabold">
                    <Printer size={17} className="text-sky-600" />
                    Daftar Rapor Warga Belajar ({filteredSiswaList.length} siswa)
                  </h3>
                  <p className={`mt-0.5 text-xs ${isDark ? "text-slate-400" : "text-slate-600"}`}>
                    Tombol <strong className="text-amber-700">Cetak (Kuning)</strong> menandakan status masih <strong>Simpan Draf</strong>; tombol <strong className="text-emerald-700">Cetak (Hijau)</strong> menandakan status sudah <strong>Siap Cetak</strong>. Klik <strong>Pratinjau</strong> untuk membuka dokumen rapor di bawah baris siswa.
                  </p>
                </div>
                <span className={`text-xs font-semibold ${isDark ? "text-slate-400" : "text-slate-500"}`}>
                  Kelas {activeKelasName} · {activeTahunObj ? `${activeTahunObj.nama} (${activeTahunObj.semester})` : "-"}
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[780px] border-collapse text-left text-xs">
                  <thead>
                    <tr className={isDark ? "border-b border-slate-700 bg-slate-800/80 text-slate-200" : "border-b border-slate-200 bg-slate-50 font-extrabold text-slate-800"}>
                      <th className="w-12 px-4 py-3 text-center">No</th>
                      <th className="px-4 py-3">Nama Warga Belajar / NISN</th>
                      <th className="w-44 px-3 py-3 text-center">Nilai &amp; Kehadiran</th>
                      <th className="w-32 px-3 py-3 text-center">Status Rapor</th>
                      <th className="w-36 px-3 py-3 text-center">Portal Siswa</th>
                      <th className="w-60 px-4 py-3 text-right">Pratinjau &amp; Cetak</th>
                    </tr>
                  </thead>
                  <tbody className={isDark ? "divide-y divide-slate-800" : "divide-y divide-slate-200/80"}>
                    {filteredSiswaList.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-xs text-slate-500">
                          Tidak ada warga belajar yang cocok dengan pencarian &ldquo;{studentSearch}&rdquo;.
                        </td>
                      </tr>
                    ) : (
                      filteredSiswaList.map((siswa, idx) => {
                        const summary = studentRowSummaries.get(siswa.id);
                        const isExpanded = expandedRaportSiswaId === siswa.id;
                        const isReady = summary?.workflowStatus === "SIAP_CETAK";
                        const isPublished = Boolean(summary?.isPublished);
                        const isAllTransfer = Boolean(summary?.isAllTransfer);

                        return (
                          <Fragment key={siswa.id}>
                            <tr
                              className={`transition ${
                                isExpanded
                                  ? isDark
                                    ? "bg-sky-950/45"
                                    : "bg-sky-50/90"
                                  : isDark
                                    ? "hover:bg-slate-800/40"
                                    : "hover:bg-slate-50/90"
                              }`}
                            >
                              <td className="px-4 py-3 text-center font-bold tabular-nums">{idx + 1}</td>
                              <td className="px-4 py-3">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-sm font-bold">{siswa.nama}</span>
                                  {summary?.dirty && (
                                    <span className="rounded-md border border-sky-300 bg-sky-50 px-1.5 py-0.5 text-[10px] font-extrabold text-sky-900">
                                      Draf lokal
                                    </span>
                                  )}
                                </div>
                                <p className={`mt-0.5 font-mono text-[11px] ${isDark ? "text-slate-400" : "text-slate-500"}`}>
                                  NISN: {siswa.nisn || "-"}
                                </p>
                              </td>
                              <td className="px-3 py-3 text-center tabular-nums">
                                <p className="font-bold">
                                  {summary?.filledCount ?? 0}/{summary?.totalMapel ?? filteredMapels.length} mapel
                                </p>
                                <p className={`mt-0.5 font-mono text-[10px] ${isDark ? "text-slate-400" : "text-slate-500"}`}>
                                  S:{summary?.attendance.sakit ?? 0} · I:{summary?.attendance.izin ?? 0} · A:{summary?.attendance.alpa ?? 0}
                                </p>
                              </td>
                              <td className="px-3 py-3 text-center">
                                <span
                                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-extrabold ${
                                    isReady
                                      ? "border border-emerald-300 bg-emerald-100 text-emerald-900"
                                      : "border border-amber-300 bg-amber-100 text-amber-950"
                                  }`}
                                >
                                  <span className={`h-1.5 w-1.5 rounded-full ${isReady ? "bg-emerald-600" : "bg-amber-500"}`} />
                                  {isReady ? "Siap Cetak" : "Simpan Draf"}
                                </span>
                              </td>
                              <td className="px-3 py-3 text-center">
                                {isAllTransfer && !isPublished ? (
                                  <span className="inline-flex rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-900">
                                    Arsip Pindahan
                                  </span>
                                ) : (
                                  <span
                                    className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                                      isPublished ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-700"
                                    }`}
                                  >
                                    {isPublished ? "Terbit" : "Belum Terbit"}
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-3 text-right">
                                <div className="inline-flex flex-wrap items-center justify-end gap-2">
                                  <button
                                    type="button"
                                    aria-expanded={isExpanded}
                                    onClick={() => toggleRaportPreviewRow(siswa)}
                                    className={`inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                                      isExpanded
                                        ? "border-sky-600 bg-sky-700 text-white hover:bg-sky-600"
                                        : isDark
                                          ? "border-slate-600 bg-slate-800 text-slate-100 hover:bg-slate-700"
                                          : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                                    }`}
                                  >
                                    <Eye size={13} />
                                    {isExpanded ? "Tutup" : "Pratinjau"}
                                    {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                                  </button>
                                  <button
                                    type="button"
                                    title={isReady ? "Cetak Rapor (Status: Siap Cetak)" : "Cetak Rapor (Status: Simpan Draf)"}
                                    onClick={() => handlePrintStudent(siswa.id)}
                                    className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold shadow-xs transition ${
                                      isReady
                                        ? "border border-emerald-700/40 bg-emerald-600 text-white hover:bg-emerald-500"
                                        : "border border-amber-500/70 bg-amber-400 text-slate-950 hover:bg-amber-300"
                                    }`}
                                  >
                                    <Printer size={13} />
                                    Cetak
                                  </button>
                                </div>
                              </td>
                            </tr>

                            {/* Lazy-rendered inline Rapor preview tepat di bawah baris siswa yang diperluas */}
                            {isExpanded && (() => {
                              const preview = buildStudentPreviewData(siswa);
                              const previewReady = preview.draft.workflowStatus === "SIAP_CETAK";

                              return (
                                <tr className={isDark ? "bg-slate-950/75" : "bg-slate-100/80"}>
                                  <td colSpan={6} className="border-t border-sky-200/80 p-4 sm:p-5">
                                    <div className="space-y-4">
                                      <div className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 ${isDark ? "border-slate-700 bg-slate-900/90" : "border-slate-200 bg-white"}`}>
                                        <div className="flex flex-wrap items-center gap-2 text-xs">
                                          <span className="font-extrabold">Pratinjau Rapor — {siswa.nama}</span>
                                          <span
                                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                                              previewReady
                                                ? "border border-emerald-300 bg-emerald-100 text-emerald-900"
                                                : "border border-amber-300 bg-amber-100 text-amber-950"
                                            }`}
                                          >
                                            {previewReady ? "Siap Cetak" : "Simpan Draf"}
                                          </span>
                                          {preview.isAllTransferSemester && !preview.isPublished ? (
                                            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                                              Arsip Leger Pindahan
                                            </span>
                                          ) : (
                                            <span
                                              className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                                                preview.isPublished ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-700"
                                              }`}
                                            >
                                              {preview.isPublished ? "Sudah Diterbitkan ke Siswa" : "Belum Diterbitkan ke Siswa"}
                                            </span>
                                          )}
                                        </div>

                                        <div className="flex flex-wrap items-center gap-2">
                                          {preview.isAllTransferSemester && (
                                            <button
                                              type="button"
                                              disabled={busy || !effectiveTahunId}
                                              onClick={() => void switchSemesterSourceMode(siswa.id, "raport")}
                                              className="rounded-xl border border-indigo-300 bg-indigo-50 px-3 py-1.5 text-xs font-extrabold text-indigo-900 hover:bg-indigo-100 disabled:opacity-50"
                                            >
                                              Ubah ke Rapor Reguler
                                            </button>
                                          )}
                                          {(!preview.isAllTransferSemester || preview.isPublished) && (
                                            <button
                                              type="button"
                                              disabled={busy || !effectiveTahunId}
                                              onClick={() => void togglePublishRaport(!preview.isPublished, false, siswa.id)}
                                              className={`rounded-xl px-3 py-1.5 text-xs font-extrabold text-white transition disabled:opacity-50 ${
                                                preview.isPublished ? "bg-amber-600 hover:bg-amber-500" : "bg-sky-700 hover:bg-sky-600"
                                              }`}
                                            >
                                              {preview.isPublished ? "Tarik Terbitan" : "Terbitkan ke Siswa"}
                                            </button>
                                          )}
                                          <button
                                            type="button"
                                            onClick={() => openStudentInInputTab(siswa.id)}
                                            className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                                          >
                                            ← Edit Input Rapor
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => handlePrintStudent(siswa.id)}
                                            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-extrabold shadow-xs transition ${
                                              previewReady
                                                ? "border border-emerald-700/40 bg-emerald-600 text-white hover:bg-emerald-500"
                                                : "border border-amber-500/70 bg-amber-400 text-slate-950 hover:bg-amber-300"
                                            }`}
                                          >
                                            <Printer size={14} />
                                            {preview.isAllTransferSemester ? "Cetak Rekap Pindahan" : "Cetak / PDF Rapor"}
                                          </button>
                                        </div>
                                      </div>

                                      <div className="mx-auto max-w-[920px]">
                                        <RaportPreviewSheet
                                          sekolah={data.sekolah}
                                          kopSurat={data.kopSurat}
                                          waliKelasNama={data.waliKelasNama}
                                          kelasName={activeKelasName}
                                          faseLabel={preview.phaseInfo.fase}
                                          programDisplayLabel={preview.programDisplayLabel}
                                          tahunLabel={
                                            activeTahunObj
                                              ? `${activeTahunObj.nama} (${activeTahunObj.semester})`
                                              : "2026/2027"
                                          }
                                          semesterLabel={activeTahunObj?.semester ?? ""}
                                          tahunNama={activeTahunObj?.nama ?? ""}
                                          siswa={siswa}
                                          kelompokUmumScores={preview.kelompokUmumScores}
                                          kelompokKeterampilanScores={preview.kelompokKeterampilanScores}
                                          allScores={preview.scores}
                                          totalSkk={preview.totalSkk}
                                          isAllTransferSemester={preview.isAllTransferSemester}
                                          hasTransferScoresInSemester={preview.hasTransferScoresInSemester}
                                          raportExtra={preview.draft.raportExtra}
                                          titiMangsa={titiMangsa}
                                          watermarkMode={watermarkMode}
                                          watermarkOpacity={watermarkOpacity}
                                          watermarkSize={watermarkSize}
                                          paperSize={paperSize}
                                          showKopSurat={showKopSurat}
                                          showSkkColumn={showSkkColumn}
                                          catatanWali={preview.draft.catatanWali}
                                          statusKenaikanLabel={
                                            STATUS_KENAIKAN_LABELS[preview.draft.statusKenaikan] ??
                                            preview.draft.statusKenaikan
                                          }
                                          attendance={preview.attendance}
                                          sheetClassName="rounded-2xl border border-slate-300 bg-white p-6 text-slate-900 shadow-sm sm:p-8"
                                        />
                                      </div>

                                      <div className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 ${isDark ? "border-slate-700 bg-slate-900/90" : "border-slate-200 bg-white"}`}>
                                        <span className={`text-xs font-semibold ${isDark ? "text-slate-300" : "text-slate-600"}`}>
                                          Akhir pratinjau rapor — <strong className={isDark ? "text-white" : "text-slate-900"}>{siswa.nama}</strong>
                                        </span>
                                        <div className="flex flex-wrap items-center gap-2">
                                          <button
                                            type="button"
                                            onClick={() => handlePrintStudent(siswa.id)}
                                            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-extrabold shadow-xs transition ${
                                              previewReady
                                                ? "border border-emerald-700/40 bg-emerald-600 text-white hover:bg-emerald-500"
                                                : "border border-amber-500/70 bg-amber-400 text-slate-950 hover:bg-amber-300"
                                            }`}
                                          >
                                            <Printer size={14} />
                                            {preview.isAllTransferSemester ? "Cetak Rekap Pindahan" : "Cetak / PDF Rapor"}
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setExpandedRaportSiswaId((prev) => (prev === siswa.id ? null : prev))}
                                            className={`inline-flex items-center gap-1.5 rounded-xl border px-4 py-1.5 text-xs font-extrabold transition ${
                                              isDark
                                                ? "border-slate-600 bg-slate-800 text-slate-100 hover:bg-slate-700"
                                                : "border-slate-300 bg-slate-100 text-slate-800 hover:bg-slate-200"
                                            }`}
                                          >
                                            <ChevronUp size={14} />
                                            Tutup
                                          </button>
                                        </div>
                                      </div>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })()}
                          </Fragment>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
      </div>

      {raportSubTab === "leger" && data && (
        <RaportLegerPanel
          data={{
            sekolah: data.sekolah,
            kopSurat: data.kopSurat,
            kelasName: activeProgram === "PAKET_C" ? `${activeKelasName} (${paketCTrack})` : activeKelasName,
            tahunLabel: activeTahunObj ? `${activeTahunObj.nama} (${activeTahunObj.semester})` : "-",
            waliKelasNama: data.waliKelasNama,
            mapel: filteredMapels,
            siswa: data.siswa,
            nilai: data.nilai,
          }}
        />
      )}

      {/* Kontainer cetak khusus (.print-only) di luar tabel agar bingkai, margin, dan pembersihan footer cetak tetap identik & utuh */}
      {raportSubTab === "raport" && data && printTargetSiswa && printTargetPreview && (
        <div className="print-only">
          <RaportPreviewSheet
            isPrintSheet
            sekolah={data.sekolah}
            kopSurat={data.kopSurat}
            waliKelasNama={data.waliKelasNama}
            kelasName={activeKelasName}
            faseLabel={printTargetPreview.phaseInfo.fase}
            programDisplayLabel={printTargetPreview.programDisplayLabel}
            tahunLabel={activeTahunObj ? `${activeTahunObj.nama} (${activeTahunObj.semester})` : "2026/2027"}
            semesterLabel={activeTahunObj?.semester ?? ""}
            tahunNama={activeTahunObj?.nama ?? ""}
            siswa={printTargetSiswa}
            kelompokUmumScores={printTargetPreview.kelompokUmumScores}
            kelompokKeterampilanScores={printTargetPreview.kelompokKeterampilanScores}
            allScores={printTargetPreview.scores}
            totalSkk={printTargetPreview.totalSkk}
            isAllTransferSemester={printTargetPreview.isAllTransferSemester}
            hasTransferScoresInSemester={printTargetPreview.hasTransferScoresInSemester}
            raportExtra={printTargetPreview.draft.raportExtra}
            titiMangsa={titiMangsa}
            watermarkMode={watermarkMode}
            watermarkOpacity={watermarkOpacity}
            watermarkSize={watermarkSize}
            paperSize={paperSize}
            showKopSurat={showKopSurat}
            showSkkColumn={showSkkColumn}
            catatanWali={printTargetPreview.draft.catatanWali}
            statusKenaikanLabel={
              STATUS_KENAIKAN_LABELS[printTargetPreview.draft.statusKenaikan] ??
              printTargetPreview.draft.statusKenaikan
            }
            attendance={printTargetPreview.attendance}
          />
        </div>
      )}

      {printSettingsOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-pengaturan-cetak-title"
            className="fixed inset-0 z-[9999] flex items-center justify-center overflow-y-auto bg-slate-900/50 p-4 backdrop-blur-[2px]"
            onClick={(e) => {
              if (e.target === e.currentTarget) setPrintSettingsOpen(false);
            }}
          >
            <div
              className={`relative flex max-h-[88dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl shadow-2xl ${
                isDark ? "border border-slate-700 bg-slate-900 text-slate-100" : "bg-white text-slate-900"
              }`}
            >
            {/* Header (tetap / shrink-0) */}
            <div
              className={`flex shrink-0 items-center justify-between gap-3 border-b px-5 py-3.5 ${
                isDark ? "border-slate-700/80" : "border-slate-200"
              }`}
            >
              <div className="flex items-center gap-2">
                <SlidersHorizontal size={18} className="text-sky-700 dark:text-sky-400" aria-hidden="true" />
                <h2 id="modal-pengaturan-cetak-title" className="text-base font-extrabold">
                  Pengaturan Cetak &amp; E-Rapor
                </h2>
              </div>
              <button
                type="button"
                aria-label="Tutup pengaturan cetak"
                onClick={() => setPrintSettingsOpen(false)}
                className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition cursor-pointer ${
                  isDark ? "text-slate-400 hover:bg-slate-800 hover:text-white" : "text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <X size={18} />
              </button>
            </div>

            {/* Body (scrollable) */}
            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3 text-xs">
              {/* 1. Titi Mangsa Rapor + Badge Terkunci + Reset Hari Ini dalam 1 baris flex-wrap */}
              <div className={`rounded-xl border p-3 ${isDark ? "border-slate-700 bg-slate-950/50" : "border-slate-200 bg-slate-50/70"}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <label htmlFor="modal-titi-mangsa" className="font-extrabold">
                    Titi Mangsa Rapor
                  </label>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                      titiMangsaLocked ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900"
                    }`}
                  >
                    {titiMangsaLocked ? <Lock size={10} /> : <Unlock size={10} />}
                    {titiMangsaLocked ? "Terkunci (Lokal)" : "Otomatis"}
                  </span>
                  <input
                    id="modal-titi-mangsa"
                    type="date"
                    value={titiMangsa}
                    disabled={loading || !effectiveTahunId}
                    onChange={(e) => updateTitiMangsa(e.target.value, true)}
                    className={`min-w-[150px] flex-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                      isDark ? "border-slate-700 bg-slate-900 text-white" : "border-slate-300 bg-white text-slate-900"
                    }`}
                  />
                  <button
                    type="button"
                    disabled={loading || !effectiveTahunId}
                    onClick={handleResetTitiMangsaToday}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition cursor-pointer disabled:opacity-50 ${
                      isDark
                        ? "border-slate-600 bg-slate-800 text-slate-200 hover:bg-slate-700"
                        : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    <RotateCcw size={12} />
                    Reset ke Tanggal Hari Ini
                  </button>
                </div>
                <p className={`mt-1.5 text-[11px] ${isDark ? "text-slate-400" : "text-slate-500"}`}>
                  Tersimpan lokal untuk {activeYearName || "-"} ({activeSemesterValue}); terkunci saat reload, ganti tab, atau ganti kelas.
                </p>
              </div>

              {/* 2. Ukuran Kertas (A4 / F4 Folio) */}
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-extrabold mr-1">Ukuran Kertas:</span>
                  {(
                    [
                      { id: "a4", label: "A4 (210×297mm)" },
                      { id: "f4", label: "F4 / Folio (215×330mm)" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={paperSize === opt.id}
                      onClick={() => handleSelectPaperSize(opt.id)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                        paperSize === opt.id
                          ? "bg-sky-700 text-white shadow-xs"
                          : isDark
                            ? "bg-slate-800 text-slate-300 hover:bg-slate-700"
                            : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <p className={`text-[11px] ${isDark ? "text-slate-400" : "text-slate-500"}`}>
                  Jika driver printer/browser mengunci ukuran kertas, pilih ukuran yang sama di dialog Print.
                </p>
              </div>

              {/* 3. Watermark Lembar Rapor */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-extrabold mr-1">Watermark:</span>
                {(
                  [
                    { id: "logo_lembaga", label: "Logo Lembaga" },
                    { id: "tut_wuri", label: "Tut Wuri Handayani" },
                    { id: "none", label: "Tanpa Watermark" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={watermarkMode === opt.id}
                    onClick={() => handleSelectWatermarkMode(opt.id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                      watermarkMode === opt.id
                        ? "bg-sky-700 text-white shadow-xs"
                        : isDark
                          ? "bg-slate-800 text-slate-300 hover:bg-slate-700"
                          : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
                {watermarkMode === "logo_lembaga" && !(data?.kopSurat?.logoUrl || data?.sekolah?.logoUrl) && (
                  <span className="w-full text-[11px] font-semibold text-amber-700">
                    Logo lembaga belum diunggah — unggah di Pengaturan Lembaga atau pilih Tut Wuri Handayani.
                  </span>
                )}
              </div>

              {watermarkMode !== "none" && (
                <div className={`grid gap-3 rounded-xl border px-3 py-2.5 sm:grid-cols-2 ${isDark ? "border-slate-700 bg-slate-950/40" : "border-slate-200 bg-slate-50/70"}`}>
                  <label className="block space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-bold">
                      <span>Kontras Watermark</span>
                      <span className="tabular-nums text-sky-700 dark:text-sky-400">{watermarkOpacity}%</span>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={15}
                      step={1}
                      value={watermarkOpacity}
                      onChange={(e) => handleChangeWatermarkOpacity(Number(e.target.value))}
                      className="h-1.5 w-full cursor-pointer accent-sky-700"
                    />
                    <div className="flex justify-between text-[10px] text-slate-400">
                      <span>5% (Samar)</span>
                      <span>15% (Jelas)</span>
                    </div>
                  </label>

                  <label className="block space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-bold">
                      <span>Ukuran Watermark</span>
                      <span className="tabular-nums text-sky-700 dark:text-sky-400">{watermarkSize} px</span>
                    </div>
                    <input
                      type="range"
                      min={180}
                      max={420}
                      step={10}
                      value={watermarkSize}
                      onChange={(e) => handleChangeWatermarkSize(Number(e.target.value))}
                      className="h-1.5 w-full cursor-pointer accent-sky-700"
                    />
                    <div className="flex justify-between text-[10px] text-slate-400">
                      <span>Kecil (180px)</span>
                      <span>Besar (420px)</span>
                    </div>
                  </label>
                </div>
              )}

              {/* 3. Chip/Toggle Ringkas Sejajar: Kop Surat Rapor & Kolom Bobot SKK */}
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  role="switch"
                  aria-checked={showKopSurat}
                  onClick={() => handleToggleKopSurat(!showKopSurat)}
                  className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                    showKopSurat
                      ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-200"
                      : isDark
                        ? "border-slate-700 bg-slate-800 text-slate-300"
                        : "border-slate-200 bg-slate-50 text-slate-600"
                  }`}
                >
                  <span
                    className={`relative inline-flex h-4 w-7 items-center rounded-full transition-colors ${
                      showKopSurat ? "bg-emerald-600" : "bg-slate-400"
                    }`}
                  >
                    <span
                      className={`inline-block h-3 w-3 rounded-full bg-white transition-transform ${
                        showKopSurat ? "translate-x-3.5" : "translate-x-0.5"
                      }`}
                    />
                  </span>
                  <span>Kop Surat Rapor: {showKopSurat ? "Tampil" : "Tanpa Kop"}</span>
                </button>

                <button
                  type="button"
                  role="switch"
                  aria-checked={showSkkColumn}
                  onClick={() => handleToggleSkkColumn(!showSkkColumn)}
                  className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                    showSkkColumn
                      ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-200"
                      : isDark
                        ? "border-slate-700 bg-slate-800 text-slate-300"
                        : "border-slate-200 bg-slate-50 text-slate-600"
                  }`}
                >
                  <span
                    className={`relative inline-flex h-4 w-7 items-center rounded-full transition-colors ${
                      showSkkColumn ? "bg-emerald-600" : "bg-slate-400"
                    }`}
                  >
                    <span
                      className={`inline-block h-3 w-3 rounded-full bg-white transition-transform ${
                        showSkkColumn ? "translate-x-3.5" : "translate-x-0.5"
                      }`}
                    />
                  </span>
                  <span>Kolom Bobot SKK: {showSkkColumn ? "Tampil" : "Sembunyi"}</span>
                </button>
              </div>

              {/* 4. Jurusan Paket C (jika Paket C) */}
              {activeProgram === "PAKET_C" && (
                <div className="flex flex-wrap items-center gap-2 border-t border-slate-200/70 pt-2.5">
                  <span className="font-extrabold mr-1">Jurusan Paket C:</span>
                  {(["IPA", "IPS"] as const).map((tr) => (
                    <button
                      key={tr}
                      type="button"
                      aria-pressed={paketCTrack === tr}
                      onClick={() => handleSelectPaketCTrack(tr)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                        paketCTrack === tr
                          ? "bg-indigo-600 text-white shadow-xs"
                          : isDark
                            ? "bg-slate-800 text-slate-300 hover:bg-slate-700"
                            : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                      }`}
                    >
                      Paket C — {tr}
                    </button>
                  ))}
                  <span className={`text-[11px] ${isDark ? "text-slate-400" : "text-slate-500"}`}>
                    {paketCTrack === "IPA" ? "(Mapel IPS disembunyikan)" : "(Mapel IPA disembunyikan)"}
                  </span>
                </div>
              )}

              {/* 5. Aksi Terpisah 1 Baris: Sinkronisasi Mapel Standar Kurikulum (dengan konfirmasi) */}
              <div
                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed px-3 py-2.5 ${
                  isDark ? "border-slate-700 bg-slate-950/40" : "border-sky-200 bg-sky-50/50"
                }`}
              >
                <span className={`text-[11px] font-medium ${isDark ? "text-slate-300" : "text-slate-700"}`}>
                  <strong>Sinkronisasi Mapel Standar:</strong> tambahkan mapel standar yang belum ada (konfirmasi dulu).
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void seedStandardSubjects()}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-sky-300 bg-white px-2.5 py-1.5 text-xs font-bold text-sky-900 hover:bg-sky-50 disabled:opacity-50 cursor-pointer"
                >
                  <Sparkles size={13} />
                  Muat Mapel Standar {activeProgram === "PAKET_C" ? `Paket C ${paketCTrack}` : activeProgram === "PAKET_B" ? "Paket B" : activeProgram === "PAKET_A" ? "Paket A" : "Kesetaraan"}
                </button>
              </div>
            </div>

            {/* Footer (tetap / shrink-0, wajib terlihat penuh) */}
            <div
              className={`flex shrink-0 flex-wrap items-center justify-between gap-2 border-t px-5 py-3 ${
                isDark ? "border-slate-700/80 bg-slate-900" : "border-slate-200 bg-slate-50/70"
              }`}
            >
              <div className="min-w-0 flex-1">
                {settingsToast && (
                  <p role="status" className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-800">
                    <CheckCircle2 size={13} className="shrink-0" />
                    <span className="truncate">{settingsToast}</span>
                  </p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPrintSettingsOpen(false)}
                  className={`rounded-xl border px-4 py-2 text-xs font-bold transition cursor-pointer ${
                    isDark
                      ? "border-slate-600 bg-slate-800 text-slate-200 hover:bg-slate-700"
                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={() => {
                    persistScopedSettings({ titiMangsaLocked: Boolean(titiMangsa) });
                    setPrintSettingsOpen(false);
                    setNotice("Pengaturan Cetak & E-Rapor berhasil disimpan.");
                    showSettingsToast("Pengaturan Cetak & E-Rapor berhasil disimpan.");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-sky-700 px-4 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-sky-800 cursor-pointer"
                >
                  <CheckCircle2 size={14} />
                  Simpan &amp; Tutup
                </button>
              </div>
            </div>
          </div>
          </div>,
          document.body,
        )}

      {/* Floating Toast Konfirmasi Simpan Pengaturan (tampil saat modal sudah ditutup) */}
      {settingsToast && !printSettingsOpen && (
        <div
          role="status"
          className="no-print fixed right-4 bottom-20 z-[60] flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-600 px-4 py-2.5 text-xs font-extrabold text-white shadow-lg md:bottom-6"
        >
          <CheckCircle2 size={15} className="shrink-0" />
          <span>{settingsToast}</span>
        </div>
      )}

      {addYearOpen && (
        <SchoolModal
          title="Tambah Tahun Ajaran & Semester"
          titleIcon={<CalendarDays size={18} className="text-sky-700" />}
          onClose={() => setAddYearOpen(false)}
        >
          <form onSubmit={handleCreateTahunAjaran} className="mt-4 space-y-3 text-sm">
            <label className="block font-semibold">
              Tahun Ajaran
              <input
                required
                type="text"
                maxLength={40}
                value={newYearName}
                onChange={(e) => setNewYearName(e.target.value)}
                placeholder="Contoh: 2026/2027"
                className={inputClass(false)}
              />
            </label>
            <label className="block font-semibold">
              Semester
              <select
                value={newYearSemester}
                onChange={(e) => setNewYearSemester(e.target.value as "Ganjil" | "Genap")}
                className={inputClass(false)}
              >
                <option value="Ganjil">Ganjil</option>
                <option value="Genap">Genap</option>
              </select>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAddYearOpen(false)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700"
              >
                Batal
              </button>
              <button type="submit" disabled={busy} className="master-primary px-5 py-2.5 text-xs disabled:opacity-50">
                {busy ? "Menyimpan..." : "Simpan Tahun Ajaran"}
              </button>
            </div>
          </form>
        </SchoolModal>
      )}
    </section>
  );
}
