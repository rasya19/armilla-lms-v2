import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Archive,
  BookOpen,
  EyeOff,
  Loader2,
  Lock,
  Pencil,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useGlassConfirm } from "./GlassConfirm";
import { invalidateCache } from "./schoolCache";
import { describeFetchError, fetchWithTimeout, isCallerAborted, readApiErrorMessage } from "./fetchWithTimeout";

export type CurriculumProgram = "PAKET_A" | "PAKET_B" | "PAKET_C_IPA" | "PAKET_C_IPS";

type ClassCurriculumOverride = {
  program?: CurriculumProgram | "AUTO";
  disabledMapelIds?: string[];
  enabledMapelIds?: string[];
};

type SchoolCurriculumConfig = {
  enabledPrograms: CurriculumProgram[];
  disabledMapelIds: string[];
  classOverrides: Record<string, ClassCurriculumOverride>;
  hideOutOfScopeData: boolean;
  archivedOutOfScopeAt: string | null;
  configured: boolean;
  updatedAt: string;
};

type OutOfScopeSummary = {
  outOfScopeMapels: Array<{ id: string; nama: string }>;
  jadwalCount: number;
  materiCount: number;
  tugasCount: number;
  draftNilaiCount: number;
  finalNilaiCount: number;
  totalAffected: number;
};

type MapelItem = { id: string; nama: string; kkm: number };
type KelasItem = { id: string; nama: string };

const PROGRAM_OPTIONS: Array<{
  id: CurriculumProgram;
  label: string;
  subtitle: string;
}> = [
  { id: "PAKET_A", label: "Paket A", subtitle: "Setara SD (Kelas 1–6)" },
  { id: "PAKET_B", label: "Paket B", subtitle: "Setara SMP (Kelas 7–9)" },
  { id: "PAKET_C_IPA", label: "Paket C — IPA", subtitle: "Setara SMA Peminatan MIPA" },
  { id: "PAKET_C_IPS", label: "Paket C — IPS", subtitle: "Setara SMA Peminatan IPS" },
];

type Props = {
  isDark: boolean;
  onSuccess?: (msg: string) => void;
  onError?: (err: string) => void;
};

export function SchoolCurriculumSettingsCard({ isDark, onSuccess, onError }: Props) {
  const confirm = useGlassConfirm();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [localError, setLocalError] = useState("");
  const [localNotice, setLocalNotice] = useState("");

  const [config, setConfig] = useState<SchoolCurriculumConfig>({
    enabledPrograms: ["PAKET_A", "PAKET_B", "PAKET_C_IPA", "PAKET_C_IPS"],
    disabledMapelIds: [],
    classOverrides: {},
    hideOutOfScopeData: false,
    archivedOutOfScopeAt: null,
    configured: false,
    updatedAt: "",
  });
  const [mapelList, setMapelList] = useState<MapelItem[]>([]);
  const [kelasList, setKelasList] = useState<KelasItem[]>([]);
  const [outOfScope, setOutOfScope] = useState<OutOfScopeSummary | null>(null);

  const [searchMapel, setSearchMapel] = useState("");
  const [scopeKelasId, setScopeKelasId] = useState<string>("GLOBAL");
  const [isEditing, setIsEditing] = useState(false);
  const [savedConfigSnapshot, setSavedConfigSnapshot] = useState<SchoolCurriculumConfig | null>(null);

  const notifySuccess = useCallback(
    (msg: string) => {
      setLocalError("");
      setLocalNotice(msg);
      onSuccess?.(msg);
    },
    [onSuccess],
  );

  const notifyError = useCallback(
    (err: string) => {
      setLocalNotice("");
      setLocalError(err);
      onError?.(err);
    },
    [onError],
  );

  const loadConfig = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    try {
      const res = await fetchWithTimeout("/api/sekolah/kurikulum-config", { signal });
      const body = (await res.json()) as {
        config?: SchoolCurriculumConfig;
        mapelList?: MapelItem[];
        kelasList?: KelasItem[];
        outOfScopeSummary?: OutOfScopeSummary;
        error?: string;
      };
      if (!res.ok) throw new Error(readApiErrorMessage(body, "Gagal memuat konfigurasi kurikulum lembaga."));
      if (body.config) setConfig(body.config);
      setMapelList(body.mapelList ?? []);
      setKelasList(body.kelasList ?? []);
      setOutOfScope(body.outOfScopeSummary ?? null);
      setLocalError("");
    } catch (failure) {
      if (!isCallerAborted(failure, signal)) {
        setLocalError(describeFetchError(failure, "Konfigurasi kurikulum belum dapat dimuat."));
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadConfig(controller.signal);
    return () => controller.abort();
  }, [loadConfig]);

  const disabledSet = useMemo(() => new Set(config.disabledMapelIds), [config.disabledMapelIds]);

  const activeOverride: ClassCurriculumOverride | null = useMemo(() => {
    if (scopeKelasId === "GLOBAL") return null;
    return config.classOverrides[scopeKelasId] ?? {};
  }, [config.classOverrides, scopeKelasId]);

  const isMapelCheckedInCurrentScope = useCallback(
    (mapelId: string): boolean => {
      if (scopeKelasId === "GLOBAL") {
        return !disabledSet.has(mapelId);
      }
      const ov = config.classOverrides[scopeKelasId];
      if (ov?.enabledMapelIds?.includes(mapelId)) return true;
      if (ov?.disabledMapelIds?.includes(mapelId)) return false;
      return !disabledSet.has(mapelId);
    },
    [config.classOverrides, disabledSet, scopeKelasId],
  );

  const toggleProgram = (prog: CurriculumProgram) => {
    setConfig((prev) => {
      const exists = prev.enabledPrograms.includes(prog);
      if (exists && prev.enabledPrograms.length <= 1) {
        return prev; // Minimal 1 program aktif
      }
      const next = exists
        ? prev.enabledPrograms.filter((p) => p !== prog)
        : [...prev.enabledPrograms, prog];
      return { ...prev, enabledPrograms: next };
    });
  };

  const toggleMapel = (mapelId: string) => {
    if (scopeKelasId === "GLOBAL") {
      setConfig((prev) => {
        const isDisabled = prev.disabledMapelIds.includes(mapelId);
        const nextDisabled = isDisabled
          ? prev.disabledMapelIds.filter((id) => id !== mapelId)
          : [...prev.disabledMapelIds, mapelId];
        return { ...prev, disabledMapelIds: nextDisabled };
      });
      return;
    }

    // Override khusus per kelas/rombel
    setConfig((prev) => {
      const curOv = prev.classOverrides[scopeKelasId] ?? {};
      const enabledIds = new Set(curOv.enabledMapelIds ?? []);
      const disabledIds = new Set(curOv.disabledMapelIds ?? []);
      const currentlyActive = enabledIds.has(mapelId)
        ? true
        : disabledIds.has(mapelId)
          ? false
          : !prev.disabledMapelIds.includes(mapelId);

      if (currentlyActive) {
        enabledIds.delete(mapelId);
        disabledIds.add(mapelId);
      } else {
        disabledIds.delete(mapelId);
        enabledIds.add(mapelId);
      }

      return {
        ...prev,
        classOverrides: {
          ...prev.classOverrides,
          [scopeKelasId]: {
            ...curOv,
            enabledMapelIds: Array.from(enabledIds),
            disabledMapelIds: Array.from(disabledIds),
          },
        },
      };
    });
  };

  const setClassProgramOverride = (program: CurriculumProgram | "AUTO") => {
    if (scopeKelasId === "GLOBAL") return;
    setConfig((prev) => {
      const curOv = prev.classOverrides[scopeKelasId] ?? {};
      return {
        ...prev,
        classOverrides: {
          ...prev.classOverrides,
          [scopeKelasId]: { ...curOv, program },
        },
      };
    });
  };

  const resetClassOverride = () => {
    if (scopeKelasId === "GLOBAL") return;
    setConfig((prev) => {
      const nextOverrides = { ...prev.classOverrides };
      delete nextOverrides[scopeKelasId];
      return { ...prev, classOverrides: nextOverrides };
    });
  };

  const filteredMapels = useMemo(() => {
    const q = searchMapel.trim().toLowerCase();
    if (!q) return mapelList;
    return mapelList.filter((m) => m.nama.toLowerCase().includes(q));
  }, [mapelList, searchMapel]);

  const activeMapelCount = useMemo(
    () => mapelList.filter((m) => isMapelCheckedInCurrentScope(m.id)).length,
    [mapelList, isMapelCheckedInCurrentScope],
  );

  const handleSaveConfig = async () => {
    setBusy("save");
    setLocalError("");
    try {
      const res = await fetchWithTimeout("/api/sekolah/kurikulum-config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabledPrograms: config.enabledPrograms,
          disabledMapelIds: config.disabledMapelIds,
          classOverrides: config.classOverrides,
          hideOutOfScopeData: config.hideOutOfScopeData,
        }),
      });
      const body = (await res.json()) as {
        config?: SchoolCurriculumConfig;
        outOfScopeSummary?: OutOfScopeSummary;
        message?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(readApiErrorMessage(body, "Gagal menyimpan pengaturan kurikulum."));
      if (body.config) {
        setConfig(body.config);
        setSavedConfigSnapshot(body.config);
        setIsEditing(false);
      }
      if (body.outOfScopeSummary) setOutOfScope(body.outOfScopeSummary);
      invalidateCache();
      notifySuccess(body.message || "Pengaturan kurikulum & peminatan mapel berhasil disimpan dan dikunci.");
    } catch (failure) {
      notifyError(describeFetchError(failure, "Pengaturan kurikulum belum dapat disimpan."));
    } finally {
      setBusy(null);
    }
  };

  const handleApplyPreset = async () => {
    const selectedLabels = PROGRAM_OPTIONS.filter((p) => config.enabledPrograms.includes(p.id))
      .map((p) => p.label)
      .join(", ");
    const ok = await confirm(
      `Terapkan Preset Mapel Sesuai Layanan? Sistem akan mengaktifkan mapel standar untuk layanan terpilih (${selectedLabels}) dan menonaktifkan mapel di luar layanan tersebut secara otomatis. Nilai raport yang sudah final tidak akan dihapus.`,
    );
    if (!ok) return;

    setBusy("preset");
    setLocalError("");
    try {
      const res = await fetchWithTimeout("/api/sekolah/kurikulum-config/apply-preset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabledPrograms: config.enabledPrograms }),
      });
      const body = (await res.json()) as {
        config?: SchoolCurriculumConfig;
        outOfScopeSummary?: OutOfScopeSummary;
        message?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(readApiErrorMessage(body, "Preset kurikulum belum dapat diterapkan."));
      if (body.config) {
        setConfig(body.config);
        setSavedConfigSnapshot(body.config);
        setIsEditing(false);
      }
      if (body.outOfScopeSummary) setOutOfScope(body.outOfScopeSummary);
      invalidateCache();
      notifySuccess(body.message || "Preset layanan berhasil diterapkan.");
    } catch (failure) {
      notifyError(describeFetchError(failure, "Preset kurikulum belum dapat diterapkan."));
    } finally {
      setBusy(null);
    }
  };

  const handleDetectOutOfScope = async () => {
    setBusy("detect");
    setLocalError("");
    try {
      const res = await fetchWithTimeout("/api/sekolah/kurikulum-config/detect-out-of-scope", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const body = (await res.json()) as {
        outOfScopeSummary?: OutOfScopeSummary;
        error?: string;
      };
      if (!res.ok) throw new Error(readApiErrorMessage(body, "Deteksi mapel di luar layanan gagal."));
      if (body.outOfScopeSummary) {
        setOutOfScope(body.outOfScopeSummary);
        notifySuccess(
          body.outOfScopeSummary.outOfScopeMapels.length === 0
            ? "Semua mata pelajaran & data akademik sudah sesuai dengan layanan aktif lembaga."
            : `Terdeteksi ${body.outOfScopeSummary.outOfScopeMapels.length} mapel di luar layanan (${body.outOfScopeSummary.totalAffected} data terkait).`,
        );
      }
    } catch (failure) {
      notifyError(describeFetchError(failure, "Deteksi mapel di luar layanan gagal."));
    } finally {
      setBusy(null);
    }
  };

  const handleResolveOutOfScope = async (action: "hide" | "archive") => {
    if (action === "archive") {
      const ok = await confirm(
        "Arsipkan Data di Luar Layanan? Jadwal KBM pada mapel di luar layanan akan dibersihkan, dan materi/tugas/draft nilai di luar layanan disembunyikan dari tampilan aktif. Nilai raport yang sudah final/terkunci tetap aman dan tidak pernah dihapus.",
      );
      if (!ok) return;
    }

    setBusy(action);
    setLocalError("");
    try {
      const res = await fetchWithTimeout("/api/sekolah/kurikulum-config/resolve-out-of-scope", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const body = (await res.json()) as {
        config?: SchoolCurriculumConfig;
        outOfScopeSummary?: OutOfScopeSummary;
        message?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(readApiErrorMessage(body, "Gagal menangani data di luar layanan."));
      if (body.config) setConfig(body.config);
      if (body.outOfScopeSummary) setOutOfScope(body.outOfScopeSummary);
      invalidateCache();
      notifySuccess(body.message || "Data di luar layanan berhasil ditangani.");
    } catch (failure) {
      notifyError(describeFetchError(failure, "Gagal menangani data di luar layanan."));
    } finally {
      setBusy(null);
    }
  };

  const cardClass = isDark
    ? "border border-slate-700/60 bg-slate-900/75 text-slate-100"
    : "border border-white/85 bg-white/95 text-slate-900 shadow-xs";

  return (
    <div className={`rounded-3xl p-5 sm:p-6 ${cardClass}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-indigo-600">
            <BookOpen size={14} aria-hidden="true" />
            Pengaturan Kurikulum &amp; Peminatan Mapel Terpusat
          </p>
          <h3 className={`mt-1 text-lg font-extrabold ${isDark ? "text-white" : "text-slate-900"}`}>
            Program Layanan &amp; Mapel Aktif Lembaga
          </h3>
          <p className={`mt-1 text-xs leading-relaxed ${isDark ? "text-slate-300" : "text-slate-600"}`}>
            Atur sekali di sini, otomatis berlaku ke <strong>Jadwal KBM (termasuk Generate Otomatis)</strong>,{" "}
            <strong>Materi &amp; Tugas</strong>, serta <strong>Nilai, E-Rapor, Leger, dan Buku Induk</strong> khusus
            lembaga Anda.
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-extrabold ${
            isEditing
              ? "bg-amber-100 text-amber-900"
              : config.configured
                ? "bg-emerald-100 text-emerald-800"
                : "bg-slate-100 text-slate-700"
          }`}
        >
          {isEditing ? (
            <>
              <Pencil size={12} aria-hidden="true" />
              Mode Edit
            </>
          ) : (
            <>
              <Lock size={12} aria-hidden="true" />
              {config.configured ? "Tersimpan · Terkunci" : "Default · Terkunci"}
            </>
          )}
        </span>
      </div>

      {loading ? (
        <div className="mt-5 flex items-center gap-2 text-sm text-slate-500">
          <Loader2 size={16} className="animate-spin" />
          Memuat konfigurasi kurikulum lembaga...
        </div>
      ) : (
        <div className="mt-5 space-y-5">
          {localError && (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-800">
              {localError}
            </div>
          )}
          {localNotice && (
            <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-800">
              {localNotice}
            </div>
          )}

          {/* 1. Program & Peminatan Layanan */}
          <div className={`rounded-2xl border p-4 ${isDark ? "border-slate-700 bg-slate-950/50" : "border-slate-200 bg-slate-50/70"}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className={`text-sm font-extrabold ${isDark ? "text-white" : "text-slate-900"}`}>
                  1. Program &amp; Peminatan Layanan
                </h4>
                <p className={`text-xs ${isDark ? "text-slate-400" : "text-slate-600"}`}>
                  Pilih jenjang dan peminatan yang diselenggarakan oleh lembaga Anda.
                </p>
              </div>
              <button
                type="button"
                disabled={busy !== null || !isEditing}
                onClick={() => void handleApplyPreset()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-300 bg-indigo-50 px-3 py-1.5 text-xs font-extrabold text-indigo-800 transition hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                <Sparkles size={13} aria-hidden="true" />
                {busy === "preset" ? "Menerapkan Preset..." : "Terapkan Preset Sesuai Layanan"}
              </button>
            </div>

            <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {PROGRAM_OPTIONS.map((prog) => {
                const active = config.enabledPrograms.includes(prog.id);
                return (
                  <label
                    key={prog.id}
                    className={`flex items-start gap-2.5 rounded-xl border p-3 transition select-none ${
                      !isEditing
                        ? isDark
                          ? "cursor-not-allowed border-slate-700 bg-slate-800/70 text-slate-300 opacity-85"
                          : "cursor-not-allowed border-slate-300 bg-slate-100 text-slate-700"
                        : active
                          ? isDark
                            ? "cursor-pointer border-indigo-400 bg-indigo-500/20 text-white"
                            : "cursor-pointer border-indigo-500 bg-indigo-50/90 text-indigo-950 shadow-2xs"
                          : isDark
                            ? "cursor-pointer border-slate-700 bg-slate-900/70 text-slate-300 hover:border-slate-600"
                            : "cursor-pointer border-slate-200 bg-white text-slate-700 hover:border-slate-300"
                    }`}
                  >
                    <input
                      type="checkbox"
                      disabled={!isEditing}
                      checked={active}
                      onChange={() => toggleProgram(prog.id)}
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-indigo-600 disabled:cursor-not-allowed"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold leading-tight">{prog.label}</p>
                      <p className={`mt-0.5 text-[11px] ${active ? (isDark ? "text-indigo-200" : "text-indigo-800/80") : "text-slate-500"}`}>
                        {prog.subtitle}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          {/* 2. Matriks Mapel Aktif Lembaga + Override Rombel */}
          <div className={`rounded-2xl border p-4 ${isDark ? "border-slate-700 bg-slate-950/50" : "border-slate-200 bg-white"}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className={`text-sm font-extrabold ${isDark ? "text-white" : "text-slate-900"}`}>
                  2. Daftar Mapel Aktif Lembaga
                </h4>
                <p className={`text-xs ${isDark ? "text-slate-400" : "text-slate-600"}`}>
                  Aktifkan atau nonaktifkan mata pelajaran secara terpusat, atau buat pengecualian khusus per rombel/kelas.
                </p>
              </div>
              <span className="rounded-full bg-indigo-100 px-2.5 py-1 text-[11px] font-extrabold text-indigo-800">
                {activeMapelCount} aktif / {mapelList.length} mapel
              </span>
            </div>

            <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
              <label className="block text-xs font-bold">
                <span className={isDark ? "text-slate-300" : "text-slate-700"}>Cakupan Pengaturan</span>
                <select
                  value={scopeKelasId}
                  onChange={(e) => setScopeKelasId(e.target.value)}
                  className={`mt-1 w-full rounded-xl border px-3 py-2 text-xs font-semibold ${
                    isDark ? "border-slate-700 bg-slate-900 text-white" : "border-slate-300 bg-white text-slate-800"
                  }`}
                >
                  <option value="GLOBAL">Global Lembaga (Berlaku ke Semua Kelas)</option>
                  {kelasList.map((k) => {
                    const hasOv = Boolean(config.classOverrides[k.id]);
                    return (
                      <option key={k.id} value={k.id}>
                        Override Khusus: {k.nama} {hasOv ? "(Ada Override)" : ""}
                      </option>
                    );
                  })}
                </select>
              </label>

              <label className="block text-xs font-bold">
                <span className={isDark ? "text-slate-300" : "text-slate-700"}>Cari Mata Pelajaran</span>
                <div className="relative mt-1">
                  <Search size={13} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={searchMapel}
                    onChange={(e) => setSearchMapel(e.target.value)}
                    placeholder="Cari nama mapel..."
                    className={`w-full rounded-xl border py-2 pr-3 pl-8 text-xs font-medium ${
                      isDark ? "border-slate-700 bg-slate-900 text-white" : "border-slate-300 bg-white text-slate-800"
                    }`}
                  />
                </div>
              </label>
            </div>

            {scopeKelasId !== "GLOBAL" && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs text-amber-950">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-extrabold">Peminatan Khusus Kelas Ini:</span>
                  <select
                    value={activeOverride?.program ?? "AUTO"}
                    onChange={(e) => setClassProgramOverride(e.target.value as CurriculumProgram | "AUTO")}
                    className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs font-bold text-slate-800"
                  >
                    <option value="AUTO">Otomatis ikuti lembaga</option>
                    {PROGRAM_OPTIONS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>
                {config.classOverrides[scopeKelasId] && (
                  <button
                    type="button"
                    onClick={resetClassOverride}
                    className="font-bold text-rose-700 underline cursor-pointer"
                  >
                    Reset Override Kelas Ini
                  </button>
                )}
              </div>
            )}

            {mapelList.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500">
                Belum ada mata pelajaran terdaftar. Tambahkan mata pelajaran di menu Master Data → Mata Pelajaran.
              </p>
            ) : (
              <div className="mt-3 grid max-h-64 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
                {filteredMapels.map((m) => {
                  const checked = isMapelCheckedInCurrentScope(m.id);
                  return (
                    <label
                      key={m.id}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs transition select-none ${
                        !isEditing
                          ? isDark
                            ? "cursor-not-allowed border-slate-700 bg-slate-800/70 text-slate-300"
                            : "cursor-not-allowed border-slate-300 bg-slate-100 text-slate-600"
                          : checked
                            ? isDark
                              ? "cursor-pointer border-emerald-500/40 bg-emerald-500/10 text-slate-100"
                              : "cursor-pointer border-emerald-200 bg-emerald-50/60 text-slate-900"
                            : isDark
                              ? "cursor-pointer border-slate-700 bg-slate-900/50 text-slate-400"
                              : "cursor-pointer border-slate-200 bg-slate-50 text-slate-400 line-through"
                      } ${!checked ? "line-through opacity-75" : ""}`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <input
                          type="checkbox"
                          disabled={!isEditing}
                          checked={checked}
                          onChange={() => toggleMapel(m.id)}
                          className="h-3.5 w-3.5 shrink-0 accent-emerald-600 disabled:cursor-not-allowed"
                        />
                        <span className="truncate font-semibold">{m.nama}</span>
                      </span>
                      <span
                        className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                          checked ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-600"
                        }`}
                      >
                        {checked ? "Aktif" : "Nonaktif"}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}

            <label className={`mt-3 flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-xs ${!isEditing ? "cursor-not-allowed border-slate-300 bg-slate-100 text-slate-600" : "cursor-pointer border-slate-200 bg-slate-50/80 text-slate-800"}`}>
              <input
                type="checkbox"
                disabled={!isEditing}
                checked={config.hideOutOfScopeData}
                onChange={(e) => setConfig((prev) => ({ ...prev, hideOutOfScopeData: e.target.checked }))}
                className="mt-0.5 h-4 w-4 accent-indigo-600 disabled:cursor-not-allowed"
              />
              <span>
                <strong>Sembunyikan data di luar layanan dari tampilan aktif</strong> — Jadwal KBM, Materi, Tugas, dan
                Buku Induk hanya menampilkan mapel yang aktif (divalidasi di sisi server/API).
              </span>
            </label>

            <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
              {isEditing ? (
                <>
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => {
                      if (savedConfigSnapshot) setConfig(savedConfigSnapshot);
                      setIsEditing(false);
                    }}
                    className={`rounded-xl border px-4 py-2.5 text-xs font-bold transition disabled:opacity-50 ${
                      isDark
                        ? "border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
                        : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => void handleSaveConfig()}
                    className="master-primary px-5 py-2.5 text-xs disabled:opacity-50"
                  >
                    {busy === "save" ? "Menyimpan Pengaturan..." : "Simpan Pengaturan Kurikulum"}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setSavedConfigSnapshot(config);
                    setIsEditing(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-300 bg-indigo-50 px-5 py-2.5 text-xs font-extrabold text-indigo-800 transition hover:bg-indigo-100 cursor-pointer"
                >
                  <Pencil size={13} aria-hidden="true" />
                  Edit Pengaturan Kurikulum
                </button>
              )}
            </div>
          </div>

          {/* 3. Deteksi & Penanganan Data Lama di Luar Layanan */}
          <div className={`rounded-2xl border p-4 ${isDark ? "border-slate-700 bg-slate-950/50" : "border-amber-200/80 bg-amber-50/40"}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className={`flex items-center gap-1.5 text-sm font-extrabold ${isDark ? "text-white" : "text-slate-900"}`}>
                  <AlertTriangle size={15} className="text-amber-600" aria-hidden="true" />
                  3. Deteksi &amp; Penanganan Data Lama di Luar Layanan
                </h4>
                <p className={`mt-0.5 text-xs ${isDark ? "text-slate-400" : "text-slate-600"}`}>
                  Periksa jadwal, materi/tugas, atau draft nilai dari data lama yang tidak sesuai dengan peminatan aktif.
                </p>
              </div>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void handleDetectOutOfScope()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-xs font-extrabold text-amber-900 hover:bg-amber-50 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw size={13} className={busy === "detect" ? "animate-spin" : ""} aria-hidden="true" />
                {busy === "detect" ? "Memeriksa..." : "Deteksi Mapel di Luar Layanan"}
              </button>
            </div>

            {outOfScope && (
              <div className="mt-3 space-y-3">
                {outOfScope.outOfScopeMapels.length === 0 ? (
                  <p className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700">
                    <ShieldCheck size={14} aria-hidden="true" />
                    Tidak ada mapel di luar layanan aktif. Semua modul sudah selaras.
                  </p>
                ) : (
                  <>
                    <div className="flex flex-wrap gap-1.5">
                      {outOfScope.outOfScopeMapels.map((m) => (
                        <span
                          key={m.id}
                          className="rounded-full border border-amber-300 bg-amber-100/80 px-2.5 py-0.5 text-[11px] font-bold text-amber-950"
                        >
                          {m.nama}
                        </span>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-5">
                      <div className="rounded-xl border border-slate-200 bg-white p-2.5 text-center">
                        <p className="text-[10px] font-bold uppercase text-slate-500">Jadwal KBM</p>
                        <p className="mt-0.5 text-base font-extrabold text-slate-900">{outOfScope.jadwalCount}</p>
                      </div>
                      <div className="rounded-xl border border-slate-200 bg-white p-2.5 text-center">
                        <p className="text-[10px] font-bold uppercase text-slate-500">Materi</p>
                        <p className="mt-0.5 text-base font-extrabold text-slate-900">{outOfScope.materiCount}</p>
                      </div>
                      <div className="rounded-xl border border-slate-200 bg-white p-2.5 text-center">
                        <p className="text-[10px] font-bold uppercase text-slate-500">Tugas</p>
                        <p className="mt-0.5 text-base font-extrabold text-slate-900">{outOfScope.tugasCount}</p>
                      </div>
                      <div className="rounded-xl border border-slate-200 bg-white p-2.5 text-center">
                        <p className="text-[10px] font-bold uppercase text-slate-500">Draft Nilai</p>
                        <p className="mt-0.5 text-base font-extrabold text-slate-900">{outOfScope.draftNilaiCount}</p>
                      </div>
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5 text-center">
                        <p className="text-[10px] font-bold uppercase text-emerald-700">Nilai Final (Aman)</p>
                        <p className="mt-0.5 text-base font-extrabold text-emerald-900">{outOfScope.finalNilaiCount}</p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={() => void handleResolveOutOfScope("hide")}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-extrabold text-slate-800 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                      >
                        <EyeOff size={13} aria-hidden="true" />
                        {busy === "hide" ? "Memproses..." : "Sembunyikan dari Tampilan Aktif"}
                      </button>
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={() => void handleResolveOutOfScope("archive")}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-extrabold text-rose-800 hover:bg-rose-100 disabled:opacity-50 cursor-pointer"
                      >
                        <Archive size={13} aria-hidden="true" />
                        {busy === "archive" ? "Mengarsipkan..." : "Arsipkan (Nilai Final Tetap Aman)"}
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
