import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  Award,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  CreditCard,
  ExternalLink,
  FileSpreadsheet,
  Globe,
  KeyRound,
  Loader2,
  Lock,
  Palette,
  Pencil,
  Printer,
  RefreshCw,
  Settings2,
  Sparkles,
  Users,
} from "lucide-react";
import { BulkClassPlacement } from "./BulkClassPlacement";
import { ClassPromotion } from "./ClassPromotion";
import { CardGridSkeleton, DashboardHero, EmptyState } from "./DashboardUI";
import {
  buildKopSuratProfile,
  KOP_FIELD_OPTIONS,
  KopSurat,
  parseKopVisibleFields,
  renderKopSuratHtml,
  serializeKopVisibleFields,
} from "./KopSurat";
import type { SchoolProfile } from "./schoolProfile";
import { SchoolModal } from "./SchoolModal";
import { SchoolCurriculumSettingsCard } from "./SchoolCurriculumSettingsCard";
import { SchoolAttendance } from "./SchoolAttendance";
import { StudentImport, type StudentImportResult } from "./StudentImport";
import { useTenantTheme } from "./TenantThemeProvider";
import { getCached, invalidateCache, setCached } from "./schoolCache";
import { getPlanBySlug, SUBSCRIPTION_PLANS, type PlanSlug } from "./subscriptionPlans";
import { deriveTenantSlugFromHost, saveCachedTenantProfile } from "./authSessionCache";
import {
  describeFetchError,
  fetchWithTimeout,
  isCallerAborted,
  isTenantBlockedPayload,
  readApiErrorMessage,
} from "./fetchWithTimeout";

export function UpgradePlanModal({
  featureName,
  requiredPlan,
  currentPlan,
  refreshing,
  onRefreshPlan,
  onClose,
}: {
  featureName: string;
  requiredPlan: Exclude<PlanSlug, "basic">;
  currentPlan: PlanSlug;
  refreshing?: boolean;
  onRefreshPlan?: () => void;
  onClose: () => void;
}) {
  const [selectedPlan, setSelectedPlan] = useState<PlanSlug>(requiredPlan);
  const [busy, setBusy] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");
  const [checkoutInfo, setCheckoutInfo] = useState<{
    orderId: string;
    reference: string | null;
    planLabel: string;
    amount: number;
    paymentUrl: string | null;
    mode: string;
    message: string;
  } | null>(null);

  const target = getPlanBySlug(selectedPlan);
  const current = getPlanBySlug(currentPlan);

  async function handleDuitkuCheckout() {
    if (busy) return;
    setBusy(true);
    setCheckoutError("");
    try {
      const res = await fetchWithTimeout(
        "/api/sekolah/langganan/checkout",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ plan: selectedPlan }),
        },
        20_000,
      );
      const body = (await res.json().catch(() => null)) as {
        error?: string;
        orderId?: string;
        reference?: string | null;
        planLabel?: string;
        amount?: number;
        paymentUrl?: string | null;
        mode?: string;
        message?: string;
      } | null;
      if (!res.ok || !body?.orderId) {
        throw new Error(readApiErrorMessage(body, "Tagihan pembayaran belum dapat dibuat saat ini."));
      }
      setCheckoutInfo({
        orderId: body.orderId,
        reference: body.reference ?? null,
        planLabel: body.planLabel || target.name,
        amount: body.amount ?? target.annualPrice,
        paymentUrl: body.paymentUrl ?? null,
        mode: body.mode || "manual-whatsapp",
        message: body.message || "Tagihan pembayaran berhasil dibuat.",
      });
      if (body.paymentUrl) {
        window.open(body.paymentUrl, "_blank", "noopener,noreferrer");
      }
    } catch (failure) {
      setCheckoutError(describeFetchError(failure, "Checkout otomatis belum tersedia saat ini."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SchoolModal
      title={`Aktivasi / Upgrade ${target.name}`}
      titleIcon={
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
          <Lock size={20} aria-hidden="true" />
        </span>
      }
      onClose={onClose}
    >
      <div className="mt-4 space-y-4 text-sm text-slate-700">
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-950">
          <p className="font-bold">
            Menu &ldquo;{featureName}&rdquo; tersedia mulai {getPlanBySlug(requiredPlan).name}.
          </p>
          <p className="mt-1 text-xs leading-5 text-amber-900">
            Paket aktif lembaga Anda saat ini adalah <strong>{current.name}</strong>. Lakukan pembayaran online via Duitku (QRIS, Virtual Account, atau E-Wallet) untuk aktivasi otomatis.
          </p>
        </div>

        <div className="grid gap-2 sm:grid-cols-3">
          {SUBSCRIPTION_PLANS.map((plan) => {
            const active = selectedPlan === plan.slug;
            return (
              <button
                key={plan.slug}
                type="button"
                onClick={() => {
                  setSelectedPlan(plan.slug);
                  setCheckoutInfo(null);
                  setCheckoutError("");
                }}
                className={`rounded-xl border p-3 text-left transition ${
                  active
                    ? "border-indigo-600 bg-indigo-50 ring-2 ring-indigo-500/20"
                    : "border-slate-200 bg-white hover:border-indigo-300"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-extrabold text-slate-900">{plan.name}</span>
                  {active && <Check size={14} className="text-indigo-600" />}
                </div>
                <p className="mt-1 text-xs font-black text-indigo-800">{plan.annualPriceLabel}</p>
                <p className="text-[11px] text-slate-500">{plan.price} {plan.period}</p>
              </button>
            );
          })}
        </div>

        <div className="rounded-2xl border border-indigo-100 bg-indigo-50/60 p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <p className="text-xs font-extrabold uppercase tracking-wider text-indigo-700">{target.name}</p>
              <p className="mt-1 text-xl font-black text-slate-900">
                {target.price} <span className="text-xs font-semibold text-slate-600">{target.period}</span>
              </p>
            </div>
            <span className="rounded-md bg-indigo-100 px-2.5 py-1 text-[11px] font-bold text-indigo-900">
              {target.badge}
            </span>
          </div>
          <p className="mt-1 text-xs font-medium text-slate-600">{target.billingNote}</p>
          <ul className="mt-3 space-y-1.5">
            {target.features.map((item) => (
              <li key={item} className="flex items-start gap-2 text-xs text-slate-800">
                <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-emerald-600" aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        {checkoutError && (
          <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
            {checkoutError}
          </p>
        )}

        {checkoutInfo && (
          <div role="status" className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-950">
            <p className="font-bold">{checkoutInfo.message}</p>
            <p className="font-mono text-[11px]">
              Order ID: <strong>{checkoutInfo.orderId}</strong> · Rp {checkoutInfo.amount.toLocaleString("id-ID")}
              {checkoutInfo.reference ? ` · Ref: ${checkoutInfo.reference}` : ""}
            </p>
            {checkoutInfo.paymentUrl && (
              <div className="pt-1">
                <a
                  href={checkoutInfo.paymentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 font-bold text-white hover:bg-emerald-500"
                >
                  Buka Halaman Pembayaran Duitku <ExternalLink size={13} />
                </a>
              </div>
            )}
            <p className="text-[11px] text-emerald-800">
              Setelah pembayaran selesai, paket lembaga akan aktif otomatis. Klik &ldquo;Cek Status Paket&rdquo; untuk menyegarkan sesi Anda.
            </p>
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleDuitkuCheckout()}
            className="master-primary inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-extrabold disabled:opacity-50"
          >
            {busy ? <Loader2 size={14} className="animate-spin" /> : <CreditCard size={14} />}
            {busy ? "Membuat Tagihan..." : "Bayar Online (QRIS / VA)"}
          </button>
          {onRefreshPlan && (
            <button
              type="button"
              disabled={refreshing}
              onClick={onRefreshPlan}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-xs font-bold text-indigo-900 hover:bg-indigo-100 disabled:opacity-50"
            >
              <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} aria-hidden="true" />
              {refreshing ? "Memeriksa..." : "Cek Status Paket"}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            Tutup
          </button>
        </div>
      </div>
    </SchoolModal>
  );
}

export function SchoolImportPanel({ onGoToStudents }: { onGoToStudents: () => void }) {
  const isDark = useTenantTheme() === "dark";
  const [result, setResult] = useState<StudentImportResult | null>(null);

  return (
    <section className="dashboard-glass space-y-6 rounded-2xl p-6">
      <DashboardHero
        title="Impor Massal Dapodik"
        description="Unggah file Excel (.xlsx) hasil unduhan Dapodik untuk menambahkan atau memperbarui hingga 500 data siswa sekaligus."
        badge="Paket Reguler+"
        action={
          <button type="button" onClick={onGoToStudents} className="dashboard-hero-action">
            <Users size={17} aria-hidden="true" />
            Lihat Data Siswa
          </button>
        }
      />
      {result && (
        <div
          role="status"
          className={`mt-5 rounded-xl border p-4 text-sm ${
            isDark
              ? "border-emerald-500/35 bg-emerald-950/50 text-emerald-200"
              : "border-emerald-200 bg-emerald-50 text-emerald-950"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="font-bold">
              Impor selesai: {result.created} siswa baru ditambahkan, {result.updated} siswa diperbarui, {result.skipped.length} baris tanpa NISN dilewati.
            </p>
            <button
              type="button"
              onClick={onGoToStudents}
              className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800"
            >
              Buka Data Siswa
            </button>
          </div>
          {result.skipped.length > 0 && (
            <ul className={`mt-2 list-inside list-disc text-xs ${isDark ? "text-emerald-200" : "text-emerald-900"}`}>
              {result.skipped.map((row) => (
                <li key={row.number}>
                  Baris {row.number}: {row.nama || "(nama kosong)"}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div
        className={`mt-4 rounded-2xl border p-4 sm:p-6 ${
          isDark
            ? "border-slate-700/60 bg-slate-900/75 text-slate-100"
            : "border-white/80 bg-white/95 text-slate-900"
        }`}
      >
        <div className="flex items-center gap-2.5">
          <span
            className={`flex h-9 w-9 items-center justify-center rounded-xl ${
              isDark ? "border border-emerald-400/25 bg-emerald-500/15 text-emerald-300" : "bg-emerald-100 text-emerald-700"
            }`}
          >
            <FileSpreadsheet size={19} aria-hidden="true" />
          </span>
          <div>
            <h3 className={`text-base font-bold ${isDark ? "text-white" : "text-slate-900"}`}>Unggah File Excel Siswa</h3>
            <p className={`text-xs ${isDark ? "text-slate-400" : "text-slate-600"}`}>Pemetaan kolom otomatis dengan pratinjau data sebelum disimpan.</p>
          </div>
        </div>
        <StudentImport
          onImported={(importRes) => {
            invalidateCache(["/api/sekolah/siswa", "/api/sekolah/ringkasan"]);
            setResult(importRes);
          }}
        />
      </div>
    </section>
  );
}

type ClassItem = { id: string; nama: string; waliGuruId: string | null; jumlahSiswa: number };
type ClassData = { kelas: ClassItem[]; guru: { id: string; nama: string }[] };

function isClassData(value: unknown): value is ClassData {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return (
    Array.isArray(record.kelas) &&
    Array.isArray(record.guru) &&
    record.kelas.every(
      (item: unknown) =>
        typeof item === "object" &&
        item !== null &&
        typeof (item as Record<string, unknown>).id === "string" &&
        typeof (item as Record<string, unknown>).nama === "string"
    )
  );
}

export function SchoolBulkPlacementView() {
  const isDark = useTenantTheme() === "dark";
  const [data, setData] = useState<ClassData | null>(() => getCached<ClassData>("/api/sekolah/kelas"));
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const [tab, setTab] = useState<"promotion" | "placement">("promotion");

  useEffect(() => {
    const controller = new AbortController();
    const cached = getCached<ClassData>("/api/sekolah/kelas");
    if (cached) setData(cached);
    fetchWithTimeout("/api/sekolah/kelas", { signal: controller.signal })
      .then(async (res) => {
        const body: unknown = await res.json();
        if (!res.ok) {
          if (res.status === 403 && isTenantBlockedPayload(body)) {
            invalidateCache();
            if (!controller.signal.aborted) {
              setData(null);
              setError(readApiErrorMessage(body, "Masa uji coba lembaga telah berakhir. Silakan hubungi admin untuk aktivasi."));
            }
            return;
          }
          throw new Error(readApiErrorMessage(body, "Data kelas belum dapat dimuat."));
        }
        if (!isClassData(body)) throw new Error("Respons kelas tidak valid.");
        setCached("/api/sekolah/kelas", body);
        if (!controller.signal.aborted) {
          setData(body);
          setError("");
        }
      })
      .catch((failure: unknown) => {
        if (!isCallerAborted(failure, controller.signal) && !cached) {
          setError(describeFetchError(failure, "Data kelas belum dapat dimuat."));
        }
      });
    return () => controller.abort();
  }, [version]);

  function handleMoved() {
    invalidateCache(["/api/sekolah/kelas", "/api/sekolah/siswa", "/api/sekolah/ringkasan"]);
    setVersion((v) => v + 1);
  }

  return (
    <section className="dashboard-glass space-y-6 rounded-2xl p-6">
      <DashboardHero
        title="Penempatan & Kenaikan Kelas"
        description="Pindahkan siswa antar-kelas secara massal untuk kenaikan jenjang atau penempatan siswa baru sekaligus."
        badge="Paket Reguler+"
      />

      <div className="mt-5 flex flex-wrap gap-2">
        <button
          type="button"
          aria-pressed={tab === "promotion"}
          onClick={() => setTab("promotion")}
          className={`rounded-full px-4 py-2.5 text-sm font-bold transition ${
            tab === "promotion"
              ? isDark
                ? "bg-gradient-to-r from-amber-400 to-amber-500 font-extrabold text-slate-950 shadow-[0_0_20px_rgba(245,158,11,0.35)]"
                : "bg-indigo-600 text-white shadow-sm"
              : isDark
                ? "border border-slate-700/70 bg-slate-800/70 text-slate-300 hover:bg-slate-700/80 hover:text-white"
                : "border border-indigo-200 bg-white text-indigo-900 hover:bg-indigo-50"
          }`}
        >
          Kenaikan Kelas Massal
        </button>
        <button
          type="button"
          aria-pressed={tab === "placement"}
          onClick={() => setTab("placement")}
          className={`rounded-full px-4 py-2.5 text-sm font-bold transition ${
            tab === "placement"
              ? isDark
                ? "bg-gradient-to-r from-amber-400 to-amber-500 font-extrabold text-slate-950 shadow-[0_0_20px_rgba(245,158,11,0.35)]"
                : "bg-indigo-600 text-white shadow-sm"
              : isDark
                ? "border border-slate-700/70 bg-slate-800/70 text-slate-300 hover:bg-slate-700/80 hover:text-white"
                : "border border-indigo-200 bg-white text-indigo-900 hover:bg-indigo-50"
          }`}
        >
          Penempatan Siswa Massal
        </button>
      </div>

      {error ? (
        <p role="alert" className="mt-4 text-sm text-rose-700">
          {error}{" "}
          <button type="button" onClick={() => setVersion((v) => v + 1)} className="font-bold underline">
            Coba lagi
          </button>
        </p>
      ) : !data ? (
        <CardGridSkeleton count={2} columns={2} />
      ) : (
        <div className="mt-5">
          {tab === "promotion" ? (
            <ClassPromotion classes={data.kelas} onMoved={handleMoved} />
          ) : (
            <BulkClassPlacement classes={data.kelas} onMoved={handleMoved} />
          )}
        </div>
      )}
    </section>
  );
}

type RecapData = {
  summary: {
    rataRataTugas: number | null;
    totalNilaiTugas: number;
    rataRataNilaiAkhir: number | null;
    totalEntriNilai: number;
    totalTugas: number;
    totalUjian: number;
    totalMateri: number;
    presensi: { hadir: number; sakit: number; izin: number; alpa: number; total: number };
  };
  perKelas: Array<{
    id: string;
    nama: string;
    jumlahSiswa: number;
    hadir: number;
    sakit: number;
    izin: number;
    alpa: number;
    totalPresensi: number;
  }>;
  nilaiTerbaru: Array<{
    id: string;
    siswaNama: string;
    mapelNama: string;
    nilaiMandiri: number;
    nilaiSimulasi: number;
    nilaiAkhir: number;
    tanggalSimulasi: string;
  }>;
};

export function SchoolAcademicRecap({
  onOpenClassroom,
  mode = "rekap",
}: {
  onOpenClassroom: () => void;
  mode?: "rekap" | "presensi";
}) {
  const isDark = useTenantTheme() === "dark";
  const isPresensiMode = mode === "presensi";
  const endpoint = isPresensiMode ? "/api/sekolah/rekap-akademik?scope=presensi" : "/api/sekolah/rekap-akademik";
  const [data, setData] = useState<RecapData | null>(() => getCached<RecapData>(endpoint));
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const cached = getCached<RecapData>(endpoint);
    if (cached) setData(cached);
    setError("");
    fetchWithTimeout(endpoint, { signal: controller.signal })
      .then(async (res) => {
        const body: unknown = await res.json();
        if (!res.ok) {
          if (res.status === 403 && isTenantBlockedPayload(body)) {
            invalidateCache();
            if (!controller.signal.aborted) {
              setData(null);
              setError(readApiErrorMessage(body, "Masa uji coba lembaga telah berakhir. Silakan hubungi admin untuk aktivasi."));
            }
            return;
          }
          throw new Error(readApiErrorMessage(body, "Rekap akademik belum dapat dimuat."));
        }
        setCached(endpoint, body as RecapData);
        setData(body as RecapData);
      })
      .catch((failure: unknown) => {
        if (!isCallerAborted(failure, controller.signal) && !cached) {
          setError(describeFetchError(failure, "Rekap akademik belum dapat dimuat."));
        }
      });
    return () => controller.abort();
  }, [endpoint, version]);

  const presensiPct =
    data && data.summary.presensi.total > 0
      ? Math.round((data.summary.presensi.hadir / data.summary.presensi.total) * 100)
      : null;

  const cardSurface = isDark
    ? "rounded-2xl border border-slate-700/60 bg-slate-900/75 p-4 text-slate-100 shadow-lg"
    : "rounded-2xl border border-white bg-white p-4 text-slate-900 shadow-xs";

  if (isPresensiMode) {
    return <SchoolAttendance role="ADMIN" onOpenClassroom={onOpenClassroom} />;
  }

  return (
    <section className="dashboard-glass space-y-6 rounded-2xl p-6">
      <DashboardHero
        title={isPresensiMode ? "Presensi Warga Belajar" : "Rekap Akademik & Nilai"}
        description={
          isPresensiMode
            ? "Pantau rekapitulasi kehadiran (Hadir, Sakit, Izin, Alpa) warga belajar per kelas secara real-time dari aktivitas Ruang KBM."
            : "Ringkasan nilai tugas, evaluasi akhir, materi ajar, serta tingkat kehadiran siswa per kelas secara real-time."
        }
        badge={isPresensiMode ? "Paket Basic+" : "Paket Reguler+"}
        action={
          <button type="button" onClick={onOpenClassroom} className="dashboard-hero-action">
            <ClipboardCheck size={17} aria-hidden="true" />
            Buka Ruang KBM
          </button>
        }
      />

      {error ? (
        <div role="alert" className={`mt-5 rounded-xl border p-4 text-sm ${isDark ? "border-rose-500/35 bg-rose-950/50 text-rose-200" : "border-transparent bg-rose-50 text-rose-800"}`}>
          {error}{" "}
          <button type="button" onClick={() => setVersion((v) => v + 1)} className="ml-2 font-bold underline">
            Muat ulang
          </button>
        </div>
      ) : !data ? (
        <CardGridSkeleton count={4} columns={4} />
      ) : (
        <div className="mt-5 space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className={cardSurface}>
              <p className={`text-xs font-bold uppercase tracking-wider ${isDark ? "text-slate-400" : "text-slate-500"}`}>Rata-rata Tugas</p>
              <p className={`mt-2 text-2xl font-black tabular-nums ${isDark ? "text-amber-300" : "text-indigo-800"}`}>
                {data.summary.rataRataTugas !== null ? data.summary.rataRataTugas : "—"}
              </p>
              <p className={`mt-1 text-xs ${isDark ? "text-slate-400" : "text-slate-600"}`}>{data.summary.totalNilaiTugas} pengumpulan dinilai</p>
            </div>
            <div className={cardSurface}>
              <p className={`text-xs font-bold uppercase tracking-wider ${isDark ? "text-slate-400" : "text-slate-500"}`}>Rata-rata Nilai Akhir</p>
              <p className={`mt-2 text-2xl font-black tabular-nums ${isDark ? "text-emerald-400" : "text-emerald-700"}`}>
                {data.summary.rataRataNilaiAkhir !== null ? data.summary.rataRataNilaiAkhir : "—"}
              </p>
              <p className={`mt-1 text-xs ${isDark ? "text-slate-400" : "text-slate-600"}`}>{data.summary.totalEntriNilai} catatan nilai</p>
            </div>
            <div className={cardSurface}>
              <p className={`text-xs font-bold uppercase tracking-wider ${isDark ? "text-slate-400" : "text-slate-500"}`}>Tingkat Kehadiran</p>
              <p className={`mt-2 text-2xl font-black tabular-nums ${isDark ? "text-sky-300" : "text-cyan-700"}`}>
                {presensiPct !== null ? `${presensiPct}%` : "—"}
              </p>
              <p className={`mt-1 text-xs ${isDark ? "text-slate-400" : "text-slate-600"}`}>
                {data.summary.presensi.hadir} hadir dari {data.summary.presensi.total} catatan
              </p>
            </div>
            <div className={cardSurface}>
              <p className={`text-xs font-bold uppercase tracking-wider ${isDark ? "text-slate-400" : "text-slate-500"}`}>Aktivitas KBM</p>
              <p className={`mt-2 text-2xl font-black tabular-nums ${isDark ? "text-white" : "text-slate-900"}`}>
                {data.summary.totalMateri + data.summary.totalTugas + data.summary.totalUjian}
              </p>
              <p className={`mt-1 text-xs ${isDark ? "text-slate-400" : "text-slate-600"}`}>
                {data.summary.totalMateri} materi · {data.summary.totalTugas} tugas · {data.summary.totalUjian} ujian
              </p>
            </div>
          </div>

          <div className={`${cardSurface} sm:p-5`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className={`text-base font-bold ${isDark ? "text-white" : "text-slate-900"}`}>Rekap Kehadiran per Kelas</h3>
              <button
                type="button"
                onClick={() => {
                  invalidateCache(endpoint);
                  setVersion((v) => v + 1);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                  isDark
                    ? "border-slate-700/80 bg-slate-800/80 text-slate-200 hover:border-amber-400/40 hover:text-amber-300"
                    : "border-slate-200 text-slate-700 hover:bg-slate-50"
                }`}
              >
                <RefreshCw size={13} aria-hidden="true" />
                Segarkan
              </button>
            </div>
            {data.perKelas.length === 0 ? (
              <EmptyState
                title="Belum ada kelas terdaftar"
                description="Buat kelas terlebih dahulu di menu Manajemen Kelas untuk memantau rekap presensi."
              />
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[38rem] text-left text-sm">
                  <thead className={isDark ? "bg-slate-950/60 text-xs uppercase text-slate-400" : "bg-slate-50 text-xs uppercase text-slate-600"}>
                    <tr>
                      <th className="p-3">Kelas</th>
                      <th className="p-3">Siswa Aktif</th>
                      <th className="p-3">Hadir</th>
                      <th className="p-3">Sakit</th>
                      <th className="p-3">Izin</th>
                      <th className="p-3">Alpa</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.perKelas.map((row) => (
                      <tr key={row.id} className={`border-t ${isDark ? "border-slate-800/70" : "border-slate-100"}`}>
                        <td className={`p-3 font-semibold ${isDark ? "text-white" : "text-slate-900"}`}>{row.nama}</td>
                        <td className="p-3 tabular-nums">{row.jumlahSiswa}</td>
                        <td className={`p-3 font-semibold tabular-nums ${isDark ? "text-emerald-400" : "text-emerald-700"}`}>{row.hadir}</td>
                        <td className={`p-3 tabular-nums ${isDark ? "text-amber-300" : "text-amber-700"}`}>{row.sakit}</td>
                        <td className={`p-3 tabular-nums ${isDark ? "text-sky-300" : "text-sky-700"}`}>{row.izin}</td>
                        <td className={`p-3 tabular-nums ${isDark ? "text-rose-400" : "text-rose-700"}`}>{row.alpa}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {!isPresensiMode && (
            <div className={`${cardSurface} sm:p-5`}>
              <div className="flex items-center gap-2">
                <Award size={18} className={isDark ? "text-amber-400" : "text-indigo-600"} aria-hidden="true" />
                <h3 className={`text-base font-bold ${isDark ? "text-white" : "text-slate-900"}`}>Catatan Nilai Terbaru</h3>
              </div>
              {data.nilaiTerbaru.length === 0 ? (
                <p
                  className={`mt-3 rounded-xl border border-dashed p-5 text-center text-sm ${
                    isDark ? "border-slate-700/70 bg-slate-950/50 text-slate-400" : "border-slate-200 text-slate-600"
                  }`}
                >
                  Belum ada entri nilai simulasi atau nilai akhir. Penilaian tugas harian tetap dapat dipantau melalui menu Ruang KBM.
                </p>
              ) : (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full min-w-[38rem] text-left text-sm">
                    <thead className={isDark ? "bg-slate-950/60 text-xs uppercase text-slate-400" : "bg-slate-50 text-xs uppercase text-slate-600"}>
                      <tr>
                        <th className="p-3">Siswa</th>
                        <th className="p-3">Mata Pelajaran</th>
                        <th className="p-3">Mandiri</th>
                        <th className="p-3">Simulasi</th>
                        <th className="p-3">Nilai Akhir</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.nilaiTerbaru.map((entry) => (
                        <tr key={entry.id} className={`border-t ${isDark ? "border-slate-800/70" : "border-slate-100"}`}>
                          <td className={`p-3 font-semibold ${isDark ? "text-white" : "text-slate-900"}`}>{entry.siswaNama}</td>
                          <td className="p-3">{entry.mapelNama}</td>
                          <td className="p-3 tabular-nums">{entry.nilaiMandiri}</td>
                          <td className="p-3 tabular-nums">{entry.nilaiSimulasi}</td>
                          <td className={`p-3 font-bold tabular-nums ${isDark ? "text-amber-300" : "text-indigo-700"}`}>{entry.nilaiAkhir}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

type IdentityPayload = {
  sekolah: { nama: string; slug: string; npsn: string | null; themeKey: string };
  kopSurat?: SchoolProfile;
  settings: {
    primary_color: string;
    logo_url: string | null;
    hero_title: string | null;
    hero_subtitle: string | null;
    show_gallery: boolean;
    show_news: boolean;
    footer_text: string | null;
  };
};

export function SchoolThemeIdentityView({
  onOpenPassword,
  onOpenAdvanced,
  canUsePro = false,
}: {
  onOpenPassword?: () => void;
  onOpenAdvanced?: () => void;
  canUsePro?: boolean;
} = {}) {
  const isDark = useTenantTheme() === "dark";
  const initialIdentity = getCached<IdentityPayload>("/api/sekolah/identitas");
  const [form, setForm] = useState(() => ({
    primary_color: initialIdentity?.settings.primary_color || "#4f46e5",
    hero_title: initialIdentity?.settings.hero_title ?? "",
    hero_subtitle: initialIdentity?.settings.hero_subtitle ?? "",
    footer_text: initialIdentity?.settings.footer_text ?? "",
    show_gallery: initialIdentity?.settings.show_gallery ?? true,
    show_news: initialIdentity?.settings.show_news ?? true,
  }));
  const [kopForm, setKopForm] = useState<SchoolProfile>(() =>
    buildKopSuratProfile(initialIdentity?.kopSurat, {
      nama: initialIdentity?.sekolah.nama || "PKBM",
      npsn: initialIdentity?.sekolah.npsn ?? null,
      logoUrl: initialIdentity?.settings.logo_url ?? null,
    }),
  );
  const [kopBusy, setKopBusy] = useState(false);
  const [identityEditing, setIdentityEditing] = useState(false);
  const [kopEditing, setKopEditing] = useState(false);
  const [savedIdentitySnapshot, setSavedIdentitySnapshot] = useState(form);
  const [savedKopSnapshot, setSavedKopSnapshot] = useState(kopForm);
  const [loading, setLoading] = useState(!initialIdentity);
  const [formBusy, setFormBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const [aiQuota, setAiQuota] = useState<{
    isPro: boolean;
    resetDateLabel: string;
    hasFallbackKey: boolean;
    maskedFallbackKey: string | null;
    cbtGenerate: { limit: number; used: number; remaining: number };
    assistant: { limit: number; used: number; remaining: number };
  } | null>(null);
  const [fallbackKeyInput, setFallbackKeyInput] = useState("");
  const [fallbackBusy, setFallbackBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetchWithTimeout("/api/sekolah/ai-quota", { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) return;
        const body = (await res.json().catch(() => null)) as { quota?: typeof aiQuota } | null;
        if (body?.quota) setAiQuota(body.quota);
      })
      .catch(() => {
        // non-blocking
      });
    return () => controller.abort();
  }, []);

  async function saveFallbackApiKey(clear = false) {
    if (fallbackBusy) return;
    setFallbackBusy(true);
    setError("");
    setMessage("");
    try {
      const res = await fetchWithTimeout("/api/sekolah/ai-fallback-key", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ geminiApiKey: clear ? "" : fallbackKeyInput.trim() }),
      });
      const body = (await res.json().catch(() => null)) as {
        quota?: typeof aiQuota;
        message?: string;
        error?: string;
      } | null;
      if (!res.ok) throw new Error(readApiErrorMessage(body, "Gagal memperbarui API Key Gemini lembaga."));
      if (body?.quota) setAiQuota(body.quota);
      setFallbackKeyInput("");
      setMessage(body?.message || (clear ? "API Key Gemini cadangan dihapus." : "API Key Gemini cadangan disimpan."));
    } catch (failure) {
      setError(describeFetchError(failure, "API Key Gemini cadangan belum dapat disimpan."));
    } finally {
      setFallbackBusy(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    const cached = getCached<IdentityPayload>("/api/sekolah/identitas");
    if (cached) {
      setForm({
        primary_color: cached.settings.primary_color || "#4f46e5",
        hero_title: cached.settings.hero_title ?? "",
        hero_subtitle: cached.settings.hero_subtitle ?? "",
        footer_text: cached.settings.footer_text ?? "",
        show_gallery: cached.settings.show_gallery,
        show_news: cached.settings.show_news,
      });
      setKopForm(
        buildKopSuratProfile(cached.kopSurat, {
          nama: cached.sekolah.nama,
          npsn: cached.sekolah.npsn,
          logoUrl: cached.settings.logo_url,
        }),
      );
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError("");
    fetchWithTimeout("/api/sekolah/identitas", { signal: controller.signal })
      .then(async (res) => {
        const body: unknown = await res.json();
        if (!res.ok) {
          if (res.status === 403 && isTenantBlockedPayload(body)) {
            invalidateCache();
            if (!controller.signal.aborted) {
              setError(readApiErrorMessage(body, "Masa uji coba lembaga telah berakhir. Silakan hubungi admin untuk aktivasi."));
            }
            return;
          }
          throw new Error(readApiErrorMessage(body, "Profil dan identitas sekolah belum dapat dimuat."));
        }
        const data = body as IdentityPayload;
        setCached("/api/sekolah/identitas", data);
        setKopForm(
          buildKopSuratProfile(data.kopSurat, {
            nama: data.sekolah.nama,
            npsn: data.sekolah.npsn,
            logoUrl: data.settings.logo_url,
          }),
        );
        saveCachedTenantProfile(data.sekolah.slug || deriveTenantSlugFromHost(), {
          nama: data.sekolah.nama,
          slug: data.sekolah.slug,
          logoUrl: data.kopSurat?.logoUrl ?? data.settings.logo_url ?? null,
          themeKey: data.sekolah.themeKey,
        });
        setForm({
          primary_color: data.settings.primary_color || "#4f46e5",
          hero_title: data.settings.hero_title ?? "",
          hero_subtitle: data.settings.hero_subtitle ?? "",
          footer_text: data.settings.footer_text ?? "",
          show_gallery: data.settings.show_gallery,
          show_news: data.settings.show_news,
        });
      })
      .catch((failure: unknown) => {
        if (!isCallerAborted(failure, controller.signal) && !cached) {
          setError(describeFetchError(failure, "Pengaturan belum dapat dimuat."));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  async function saveIdentity(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormBusy(true);
    setError("");
    setMessage("");
    try {
      const res = await fetchWithTimeout("/api/sekolah/identitas", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const body: unknown = await res.json();
      if (!res.ok) {
        throw new Error(readApiErrorMessage(body, "Identitas portal lembaga gagal disimpan."));
      }
      invalidateCache(["/api/sekolah/identitas", "/api/sekolah/pengaturan"]);
      setSavedIdentitySnapshot(form);
      setIdentityEditing(false);
      setMessage("Identitas portal lembaga berhasil disimpan dan dikunci.");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (failure: unknown) {
      setError(describeFetchError(failure, "Identitas portal lembaga gagal disimpan."));
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setFormBusy(false);
    }
  }

  function handleKopLogoUpload(file: File | undefined) {
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 1024 * 1024) {
      setError("Logo PKBM harus berformat PNG, JPG, atau WebP dengan ukuran maksimal 1 MB.");
      return;
    }
    setError("");
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setKopForm((prev) => ({ ...prev, logoUrl: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  }

  function handleKopYayasanLogoUpload(file: File | undefined) {
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 1024 * 1024) {
      setError("Logo yayasan harus berformat PNG, JPG, atau WebP dengan ukuran maksimal 1 MB.");
      return;
    }
    setError("");
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setKopForm((prev) => ({ ...prev, logoYayasanUrl: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  }

  async function saveKopSurat(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (kopBusy) return;
    setKopBusy(true);
    setError("");
    setMessage("");
    try {
      const { nama: _lockedNama, npsn: _lockedNpsn, ...editableKopPayload } = kopForm;
      const res = await fetchWithTimeout("/api/sekolah/kop-surat", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editableKopPayload),
      });
      const body = (await res.json().catch(() => null)) as { kopSurat?: SchoolProfile; message?: string; error?: string } | null;
      if (!res.ok) {
        throw new Error(readApiErrorMessage(body, "Konfigurasi kop surat gagal disimpan."));
      }
      if (body?.kopSurat) {
        setKopForm(body.kopSurat);
        const cached = getCached<IdentityPayload>("/api/sekolah/identitas");
        const slugKey = cached?.sekolah.slug || deriveTenantSlugFromHost();
        if (slugKey) {
          saveCachedTenantProfile(slugKey, {
            nama: body.kopSurat.nama || cached?.sekolah.nama || "PKBM",
            slug: slugKey,
            logoUrl: body.kopSurat.logoUrl ?? null,
          });
        }
      }
      invalidateCache(["/api/sekolah/identitas", "/api/sekolah/pengaturan", "/api/sekolah/kop-surat", "/api/sekolah/raport"]);
      setSavedKopSnapshot(body?.kopSurat ?? kopForm);
      setKopEditing(false);
      setMessage(
        body?.message ||
          "Konfigurasi kop surat dan logo PKBM berhasil disimpan & dikunci untuk portal serta seluruh dokumen cetak resmi.",
      );
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (failure) {
      setError(describeFetchError(failure, "Konfigurasi kop surat gagal disimpan."));
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setKopBusy(false);
    }
  }

  const panelClass = isDark
    ? "rounded-2xl border border-slate-700/60 bg-slate-900/75 p-4 text-slate-100 sm:p-5"
    : "rounded-2xl border border-white bg-white p-4 text-slate-900 sm:p-5";
  const inputClass = isDark
    ? "mt-1.5 w-full rounded-xl border border-slate-700/80 bg-slate-950/75 px-3.5 py-2.5 text-sm font-normal text-slate-100"
    : "mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-normal text-slate-900";
  const lockedInputClass = isDark
    ? "mt-1.5 w-full cursor-not-allowed rounded-xl border border-slate-700/70 bg-slate-800/85 px-3.5 py-2.5 text-sm font-medium text-slate-300"
    : "mt-1.5 w-full cursor-not-allowed rounded-xl border border-slate-300 bg-slate-100 px-3.5 py-2.5 text-sm font-medium text-slate-700";
  const identityInputClass = identityEditing ? inputClass : lockedInputClass;
  const kopInputClass = kopEditing ? inputClass : lockedInputClass;

  return (
    <section className="dashboard-glass space-y-6 rounded-2xl p-6">
      <DashboardHero
        eyebrow="PROFIL & IDENTITAS"
        title="Profil & Identitas Sekolah"
        description="Kelola cadangan API Key AI, identitas portal lembaga, dan konfigurasi kop surat resmi sekolah dalam satu halaman."
        action={
          (onOpenPassword || onOpenAdvanced) ? (
            <div className="flex flex-wrap gap-2">
              {onOpenPassword && (
                <button type="button" onClick={onOpenPassword} className="dashboard-hero-action">
                  <KeyRound size={15} aria-hidden="true" />
                  Ganti Password
                </button>
              )}
              {onOpenAdvanced && (
                <button type="button" onClick={onOpenAdvanced} className="dashboard-hero-action dashboard-hero-secondary">
                  {!canUsePro && <Lock size={14} aria-hidden="true" />}
                  <Settings2 size={15} aria-hidden="true" />
                  Pengaturan Lanjutan
                </button>
              )}
            </div>
          ) : undefined
        }
      />

      {error && (
        <p role="alert" className={`mt-4 rounded-xl border p-4 text-sm font-semibold ${isDark ? "border-rose-500/35 bg-rose-950/50 text-rose-200" : "border-transparent bg-rose-50 text-rose-800"}`}>
          {error}
        </p>
      )}
      {message && (
        <p role="status" className={`mt-4 rounded-xl border p-4 text-sm font-semibold ${isDark ? "border-emerald-500/35 bg-emerald-950/50 text-emerald-200" : "border-transparent bg-emerald-50 text-emerald-900"}`}>
          {message}
        </p>
      )}

      {loading ? (
        <CardGridSkeleton count={3} columns={3} />
      ) : (
        <div className="mt-5 space-y-6">
          {/* 1. API Key Gemini Mandiri Lembaga (Opsional — Cadangan Kuota AI) */}
          <div className={panelClass}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className={`flex items-center gap-2 text-base font-bold ${isDark ? "text-white" : "text-slate-900"}`}>
                  <Sparkles size={18} className={isDark ? "text-amber-400" : "text-indigo-600"} aria-hidden="true" />
                  API Key Gemini Mandiri Lembaga (Opsional · Cadangan Kuota AI)
                </h3>
                <p className={`mt-1 text-xs leading-relaxed ${isDark ? "text-slate-400" : "text-slate-600"}`}>
                  <strong>Tidak wajib diisi.</strong> Paket Pro sudah mendapatkan kuota bulanan wajar dari platform (<strong>25x Generate Soal CBT AI</strong> &amp; <strong>400 pesan Asisten Belajar AI</strong> per bulan, reset otomatis setiap tanggal 1). Kunci API Gemini milik lembaga ini <strong>hanya dipakai otomatis sebagai cadangan (fallback)</strong> apabila kuota bulanan dari vendor sudah habis.
                </p>
              </div>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-extrabold ${
                  aiQuota?.hasFallbackKey
                    ? "bg-emerald-100 text-emerald-800"
                    : isDark
                      ? "bg-slate-800 text-slate-300"
                      : "bg-slate-100 text-slate-600"
                }`}
              >
                {aiQuota?.hasFallbackKey ? `Cadangan Aktif (${aiQuota.maskedFallbackKey})` : "Belum Diatur (Opsional)"}
              </span>
            </div>

            {aiQuota && (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className={`rounded-xl border p-3 text-xs ${isDark ? "border-slate-700 bg-slate-950/60" : "border-slate-200 bg-slate-50"}`}>
                  <p className="font-bold">Kuota Generator Soal CBT AI Bulan Ini</p>
                  <p className="mt-1 text-sm font-black tabular-nums">
                    {aiQuota.isPro ? `Sisa ${aiQuota.cbtGenerate.remaining} / ${aiQuota.cbtGenerate.limit}x` : "Khusus Paket Pro (0/0)"}
                  </p>
                  <p className={`mt-0.5 text-[11px] ${isDark ? "text-slate-400" : "text-slate-500"}`}>
                    Reset otomatis: {aiQuota.resetDateLabel}
                  </p>
                </div>
                <div className={`rounded-xl border p-3 text-xs ${isDark ? "border-slate-700 bg-slate-950/60" : "border-slate-200 bg-slate-50"}`}>
                  <p className="font-bold">Kuota Asisten Belajar AI Bulan Ini</p>
                  <p className="mt-1 text-sm font-black tabular-nums">
                    {aiQuota.isPro ? `Sisa ${aiQuota.assistant.remaining} / ${aiQuota.assistant.limit} pesan` : "Khusus Paket Pro (0/0)"}
                  </p>
                  <p className={`mt-0.5 text-[11px] ${isDark ? "text-slate-400" : "text-slate-500"}`}>
                    Reset otomatis: {aiQuota.resetDateLabel}
                  </p>
                </div>
              </div>
            )}

            <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
              <label className={`block flex-1 text-xs font-bold ${isDark ? "text-slate-200" : "text-slate-800"}`}>
                Google AI Studio / Gemini API Key (Opsional)
                <input
                  type="password"
                  autoComplete="off"
                  value={fallbackKeyInput}
                  onChange={(e) => setFallbackKeyInput(e.target.value)}
                  placeholder={
                    aiQuota?.hasFallbackKey
                      ? `Tersimpan (${aiQuota.maskedFallbackKey}) — masukkan kunci baru untuk mengganti`
                      : "AIzaSy... (kosongkan jika hanya memakai kuota bawaan Paket Pro)"
                  }
                  className={inputClass}
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={fallbackBusy || !fallbackKeyInput.trim()}
                  onClick={() => void saveFallbackApiKey(false)}
                  className="master-primary px-4 py-2.5 text-xs disabled:opacity-50"
                >
                  {fallbackBusy ? "Menyimpan..." : "Simpan API Key Cadangan"}
                </button>
                {aiQuota?.hasFallbackKey && (
                  <button
                    type="button"
                    disabled={fallbackBusy}
                    onClick={() => void saveFallbackApiKey(true)}
                    className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                  >
                    Hapus Kunci
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* 2. Identitas Portal Lembaga */}
          <form onSubmit={saveIdentity} className={panelClass}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <Globe size={19} className={isDark ? "text-amber-400" : "text-indigo-600"} aria-hidden="true" />
                <div>
                  <h3 className={`text-base font-bold ${isDark ? "text-white" : "text-slate-900"}`}>Identitas Portal Lembaga</h3>
                  <p className={`text-xs ${isDark ? "text-slate-400" : "text-slate-600"}`}>
                    Kelola judul portal, slogan, teks footer, dan visibilitas konten publik sekolah. Logo PKBM dikelola terpusat pada kartu Kop Surat Resmi di bawah.
                  </p>
                </div>
              </div>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-extrabold ${
                  identityEditing
                    ? "bg-amber-100 text-amber-900"
                    : isDark
                      ? "bg-slate-800 text-emerald-300"
                      : "bg-slate-100 text-slate-700"
                }`}
              >
                {identityEditing ? (
                  <>
                    <Pencil size={11} aria-hidden="true" />
                    Mode Edit
                  </>
                ) : (
                  <>
                    <Lock size={11} aria-hidden="true" />
                    Tersimpan · Terkunci
                  </>
                )}
              </span>
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className={`block text-sm font-semibold ${isDark ? "text-slate-200" : "text-slate-800"}`}>
                Judul Portal Lembaga
                <input
                  type="text"
                  maxLength={150}
                  disabled={!identityEditing}
                  value={form.hero_title}
                  onChange={(e) => setForm({ ...form, hero_title: e.target.value })}
                  className={identityInputClass}
                  placeholder="Contoh: Portal Belajar PKBM Harapan Bangsa"
                />
              </label>

              <label className={`block text-sm font-semibold ${isDark ? "text-slate-200" : "text-slate-800"}`}>
                Teks Footer Lembaga
                <input
                  type="text"
                  maxLength={300}
                  disabled={!identityEditing}
                  value={form.footer_text}
                  onChange={(e) => setForm({ ...form, footer_text: e.target.value })}
                  className={identityInputClass}
                />
              </label>

              <label className={`block text-sm font-semibold sm:col-span-2 ${isDark ? "text-slate-200" : "text-slate-800"}`}>
                Subjudul / Slogan Sekolah
                <textarea
                  rows={2}
                  maxLength={400}
                  disabled={!identityEditing}
                  value={form.hero_subtitle}
                  onChange={(e) => setForm({ ...form, hero_subtitle: e.target.value })}
                  className={identityInputClass}
                  placeholder="Deskripsi singkat visi belajar atau layanan pendidikan kesetaraan"
                />
              </label>

              <div className="flex flex-wrap gap-6 sm:col-span-2">
                <label className={`inline-flex items-center gap-2 text-sm font-semibold ${!identityEditing ? "cursor-not-allowed opacity-75" : ""} ${isDark ? "text-slate-200" : "text-slate-800"}`}>
                  <input
                    type="checkbox"
                    disabled={!identityEditing}
                    checked={form.show_news}
                    onChange={(e) => setForm({ ...form, show_news: e.target.checked })}
                    className="h-4 w-4 rounded border-slate-300 accent-amber-500 disabled:cursor-not-allowed"
                  />
                  Tampilkan pengumuman lembaga
                </label>
                <label className={`inline-flex items-center gap-2 text-sm font-semibold ${!identityEditing ? "cursor-not-allowed opacity-75" : ""} ${isDark ? "text-slate-200" : "text-slate-800"}`}>
                  <input
                    type="checkbox"
                    disabled={!identityEditing}
                    checked={form.show_gallery}
                    onChange={(e) => setForm({ ...form, show_gallery: e.target.checked })}
                    className="h-4 w-4 rounded border-slate-300 accent-amber-500 disabled:cursor-not-allowed"
                  />
                  Tampilkan galeri kegiatan
                </label>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap justify-end gap-2">
              {identityEditing ? (
                <>
                  <button
                    type="button"
                    disabled={formBusy}
                    onClick={() => {
                      setForm(savedIdentitySnapshot);
                      setIdentityEditing(false);
                    }}
                    className={`rounded-xl border px-4 py-2.5 text-sm font-bold transition disabled:opacity-50 ${
                      isDark
                        ? "border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
                        : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    Batal
                  </button>
                  <button type="submit" disabled={formBusy} className="master-primary px-5 py-2.5 disabled:opacity-50">
                    {formBusy ? "Menyimpan..." : "Simpan Identitas Portal"}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setSavedIdentitySnapshot(form);
                    setIdentityEditing(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-300 bg-indigo-50 px-5 py-2.5 text-sm font-extrabold text-indigo-800 transition hover:bg-indigo-100 cursor-pointer"
                >
                  <Pencil size={14} aria-hidden="true" />
                  Edit Identitas Portal
                </button>
              )}
            </div>
          </form>

          {/* 3. Konfigurasi Kop Surat Resmi Lembaga (Satu Card Utuh + Pratinjau Kop Surat Saja + Sumber Logo Tunggal) */}
          <form onSubmit={saveKopSurat} className={panelClass}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className={`text-base font-bold ${isDark ? "text-white" : "text-slate-900"}`}>
                    Konfigurasi Kop Surat Resmi Lembaga
                  </h3>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                      kopEditing
                        ? "bg-amber-100 text-amber-900"
                        : isDark
                          ? "bg-slate-800 text-emerald-300"
                          : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    {kopEditing ? (
                      <>
                        <Pencil size={10} aria-hidden="true" />
                        Mode Edit
                      </>
                    ) : (
                      <>
                        <Lock size={10} aria-hidden="true" />
                        Tersimpan · Terkunci
                      </>
                    )}
                  </span>
                </div>
                <p className={`mt-0.5 text-xs ${isDark ? "text-slate-400" : "text-slate-600"}`}>
                  Satu sumber konfigurasi untuk <strong>Logo PKBM</strong> (portal &amp; kop surat) serta identitas kop surat resmi yang otomatis diterapkan pada dokumen cetak lembaga.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const safeTitle = (kopForm.nama || "Kop_Surat_PKBM").replace(/[<>&"']/g, "");
                  const html = `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Kop Surat Resmi — ${safeTitle}</title>
  <style>
    @page { size: 215mm 330mm; margin: 12mm 14mm; }
    * { box-sizing: border-box; }
    body { margin: 0; padding: 16px; background: #f1f5f9; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; color: #0f172a; }
    .toolbar { max-width: 215mm; margin: 0 auto 12px; display: flex; justify-content: space-between; align-items: center; gap: 12px; background: #fff; border: 1px solid #cbd5e1; border-radius: 12px; padding: 10px 14px; font-size: 12px; }
    .toolbar button { border: 0; border-radius: 8px; background: #0f766e; color: #fff; font-weight: 700; padding: 8px 14px; cursor: pointer; font-size: 12px; }
    .sheet { width: 215mm; min-height: 330mm; margin: 0 auto; background: #fff; padding: 12mm 14mm; box-shadow: 0 8px 30px rgba(15, 23, 42, 0.12); }
    @media print {
      body { padding: 0; background: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .toolbar { display: none !important; }
      .sheet { width: auto; min-height: auto; margin: 0; padding: 0; box-shadow: none; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <span><strong>Lembar Kop Surat Resmi (F4 215×330 mm)</strong> — Pilih <em>Save as PDF</em> pada dialog cetak untuk menyimpan file PDF kop surat.</span>
    <button type="button" onclick="window.print()">Cetak / Simpan PDF</button>
  </div>
  <div class="sheet">
    ${renderKopSuratHtml(kopForm)}
  </div>
  <script>
    window.addEventListener("load", function () {
      setTimeout(function () { window.focus(); window.print(); }, 250);
    });
  </script>
</body>
</html>`;
                  const popup = window.open("", "_blank", "width=900,height=1100");
                  if (!popup) {
                    setError("Pop-up browser diblokir. Izinkan pop-up untuk mengunduh PDF kop surat.");
                    return;
                  }
                  popup.document.open();
                  popup.document.write(html);
                  popup.document.close();
                }}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-extrabold transition ${
                  isDark
                    ? "border-amber-400/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
                    : "border-teal-300 bg-teal-50 text-teal-900 hover:bg-teal-100"
                }`}
              >
                <Printer size={14} aria-hidden="true" />
                Download Kop (PDF F4)
              </button>
            </div>

            <div className="mt-4 rounded-2xl border border-slate-300 bg-white p-4 text-slate-900">
              <p className="mb-2 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                Pratinjau Kop Surat Resmi
              </p>
              <KopSurat profile={kopForm} />
            </div>

            <div className="mt-4">
              <span className={`block text-sm font-semibold ${isDark ? "text-slate-200" : "text-slate-800"}`}>
                Gaya Tampilan Kop Surat
              </span>
              <div className="mt-2 flex flex-wrap gap-2">
                {([
                  ["modern", "Modern (Sans-Serif)"],
                  ["klasik", "Klasik Resmi (Times New Roman / Yayasan + Akta + SK)"],
                ] as const).map(([value, label]) => {
                  const active = (kopForm.kopStyle ?? "modern") === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      disabled={!kopEditing}
                      aria-pressed={active}
                      onClick={() => setKopForm({ ...kopForm, kopStyle: value })}
                      className={`rounded-xl border px-3.5 py-2 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-70 ${
                        active
                          ? isDark
                            ? "border-amber-400 bg-amber-400 text-slate-950"
                            : "border-sky-700 bg-sky-700 text-white shadow-xs"
                          : isDark
                            ? "border-slate-700 bg-slate-900/70 text-slate-300 hover:border-slate-500"
                            : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-4">
              <span className={`block text-sm font-semibold ${isDark ? "text-slate-200" : "text-slate-800"}`}>
                Elemen yang Ditampilkan di Kop Surat
              </span>
              <p className={`mt-0.5 text-xs ${isDark ? "text-slate-400" : "text-slate-500"}`}>
                Centang informasi yang ingin muncul di kop surat (data tetap tersimpan di profil meskipun tidak dicentang).
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {(() => {
                  const visibleSet = parseKopVisibleFields(kopForm.kopVisibleFields);
                  return KOP_FIELD_OPTIONS.map((opt) => {
                    const isLockedField = opt.key === "npsn";
                    const checked = isLockedField ? true : visibleSet.has(opt.key);
                    return (
                      <label
                        key={opt.key}
                        className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-bold transition select-none ${
                          isLockedField ? "cursor-not-allowed opacity-90" : "cursor-pointer"
                        } ${
                          checked
                            ? isDark
                              ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-200"
                              : "border-sky-300 bg-sky-50 text-sky-900"
                            : isDark
                              ? "border-slate-700 bg-slate-900/60 text-slate-400"
                              : "border-slate-200 bg-slate-50 text-slate-500"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={isLockedField || !kopEditing}
                          onChange={(e) => {
                            if (isLockedField || !kopEditing) return;
                            const next = new Set(visibleSet);
                            if (e.target.checked) next.add(opt.key);
                            else next.delete(opt.key);
                            setKopForm({ ...kopForm, kopVisibleFields: serializeKopVisibleFields(next) });
                          }}
                          className="h-3.5 w-3.5 rounded border-slate-300 text-sky-600 focus:ring-sky-500 disabled:opacity-75"
                        />
                        <span>{opt.label}</span>
                        {isLockedField && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-extrabold text-amber-700 dark:text-amber-300">
                            <Lock size={10} aria-hidden="true" />
                            Wajib
                          </span>
                        )}
                      </label>
                    );
                  });
                })()}
              </div>
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div
                className={`rounded-2xl border p-3.5 sm:col-span-2 ${
                  isDark
                    ? "border-amber-400/30 bg-amber-500/10 text-amber-100"
                    : "border-amber-200 bg-amber-50/90 text-amber-950"
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-extrabold">
                  <Lock size={14} className={isDark ? "text-amber-300" : "text-amber-700"} aria-hidden="true" />
                  Identitas Resmi Terkunci Permanen (Diinput Sekali Saat Pendaftaran)
                </div>
                <p className={`mt-1 text-[11px] leading-relaxed ${isDark ? "text-amber-200/85" : "text-amber-900/90"}`}>
                  Nama Sekolah / PKBM dan NPSN dikunci permanen oleh sistem setelah pendaftaran agar lisensi portal tidak dapat diubah atau dipinjamkan ke lembaga lain.
                </p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <label className={`block text-xs font-bold ${isDark ? "text-slate-200" : "text-slate-800"}`}>
                    Nama Sekolah / PKBM (Terkunci)
                    <input
                      type="text"
                      value={kopForm.nama ?? ""}
                      readOnly
                      disabled
                      className={`mt-1.5 w-full cursor-not-allowed rounded-xl border px-3.5 py-2.5 text-sm font-semibold ${
                        isDark
                          ? "border-slate-700 bg-slate-900/80 text-slate-300"
                          : "border-slate-300 bg-slate-100 text-slate-700"
                      }`}
                    />
                  </label>
                  <label className={`block text-xs font-bold ${isDark ? "text-slate-200" : "text-slate-800"}`}>
                    NPSN Lembaga (Terkunci)
                    <input
                      type="text"
                      value={kopForm.npsn ?? "Belum tercatat"}
                      readOnly
                      disabled
                      className={`mt-1.5 w-full cursor-not-allowed rounded-xl border px-3.5 py-2.5 font-mono text-sm font-semibold ${
                        isDark
                          ? "border-slate-700 bg-slate-900/80 text-slate-300"
                          : "border-slate-300 bg-slate-100 text-slate-700"
                      }`}
                    />
                  </label>
                </div>
              </div>

              <label className={`block text-sm font-semibold ${isDark ? "text-slate-200" : "text-slate-800"}`}>
                Nama Yayasan / Penyelenggara
                <input
                  type="text"
                  maxLength={200}
                  disabled={!kopEditing}
                  value={kopForm.namaYayasan ?? ""}
                  onChange={(e) => setKopForm({ ...kopForm, namaYayasan: e.target.value })}
                  className={kopInputClass}
                  placeholder="Contoh: YAYASAN MIFTAHUL JANNAH LEBAKWANGI"
                />
              </label>
              <label className={`block text-sm font-semibold ${isDark ? "text-slate-200" : "text-slate-800"}`}>
                Nomor SK Izin Operasional
                <input
                  type="text"
                  maxLength={200}
                  disabled={!kopEditing}
                  value={kopForm.skIzinOperasional ?? ""}
                  onChange={(e) => setKopForm({ ...kopForm, skIzinOperasional: e.target.value })}
                  className={kopInputClass}
                  placeholder="Contoh: 421.9/1234-Disdikbud/2024"
                />
              </label>
              <label className={`block text-sm font-semibold ${isDark ? "text-slate-200" : "text-slate-800"}`}>
                Badan Hukum / Akta Notaris (Opsional)
                <input
                  type="text"
                  maxLength={250}
                  disabled={!kopEditing}
                  value={kopForm.aktaNotaris ?? ""}
                  onChange={(e) => setKopForm({ ...kopForm, aktaNotaris: e.target.value })}
                  className={kopInputClass}
                  placeholder="Contoh: Badan Hukum/Akta Notaris ... No 98 Tahun 2018"
                />
              </label>
              <label className={`block text-sm font-semibold ${isDark ? "text-slate-200" : "text-slate-800"}`}>
                SK Kemenkumham (Opsional)
                <input
                  type="text"
                  maxLength={250}
                  disabled={!kopEditing}
                  value={kopForm.skKemenkumham ?? ""}
                  onChange={(e) => setKopForm({ ...kopForm, skKemenkumham: e.target.value })}
                  className={kopInputClass}
                  placeholder="Contoh: SK Kemenkumham NO. AHU-0000121.AH.01.08.TAHUN 2018"
                />
              </label>
              <label className={`block text-sm font-semibold ${isDark ? "text-slate-200" : "text-slate-800"}`}>
                Nama Kepala / Ketua Lembaga
                <input
                  type="text"
                  maxLength={200}
                  disabled={!kopEditing}
                  value={kopForm.namaKetuaPkbm ?? ""}
                  onChange={(e) => setKopForm({ ...kopForm, namaKetuaPkbm: e.target.value })}
                  className={kopInputClass}
                  placeholder="Nama lengkap beserta gelar"
                />
              </label>
              <label className={`block text-sm font-semibold ${isDark ? "text-slate-200" : "text-slate-800"}`}>
                Telepon / WhatsApp Lembaga
                <input
                  type="tel"
                  maxLength={40}
                  disabled={!kopEditing}
                  value={kopForm.teleponWa ?? ""}
                  onChange={(e) => setKopForm({ ...kopForm, teleponWa: e.target.value })}
                  className={kopInputClass}
                  placeholder="Contoh: 0812-3456-7890"
                />
              </label>
              <label className={`block text-sm font-semibold sm:col-span-2 ${isDark ? "text-slate-200" : "text-slate-800"}`}>
                Alamat Lengkap Lembaga
                <input
                  type="text"
                  maxLength={500}
                  disabled={!kopEditing}
                  value={kopForm.alamatLengkap ?? ""}
                  onChange={(e) => setKopForm({ ...kopForm, alamatLengkap: e.target.value })}
                  className={kopInputClass}
                  placeholder="Jl. Pendidikan No. 10, Kec. ..."
                />
              </label>
              <label className={`block text-sm font-semibold ${isDark ? "text-slate-200" : "text-slate-800"}`}>
                Kabupaten / Kota
                <input
                  type="text"
                  maxLength={150}
                  disabled={!kopEditing}
                  value={kopForm.kabupatenKota ?? ""}
                  onChange={(e) => setKopForm({ ...kopForm, kabupatenKota: e.target.value })}
                  className={kopInputClass}
                  placeholder="Contoh: Kabupaten Kuningan"
                />
              </label>
              <label className={`block text-sm font-semibold ${isDark ? "text-slate-200" : "text-slate-800"}`}>
                Provinsi
                <input
                  type="text"
                  maxLength={150}
                  disabled={!kopEditing}
                  value={kopForm.provinsi ?? ""}
                  onChange={(e) => setKopForm({ ...kopForm, provinsi: e.target.value })}
                  className={kopInputClass}
                  placeholder="Contoh: Jawa Barat"
                />
              </label>
              <label className={`block text-sm font-semibold ${isDark ? "text-slate-200" : "text-slate-800"}`}>
                Email Lembaga
                <input
                  type="email"
                  maxLength={254}
                  disabled={!kopEditing}
                  value={kopForm.emailSekolah ?? ""}
                  onChange={(e) => setKopForm({ ...kopForm, emailSekolah: e.target.value })}
                  className={kopInputClass}
                  placeholder="info@lembaga.sch.id"
                />
              </label>
              <label className={`block text-sm font-semibold ${isDark ? "text-slate-200" : "text-slate-800"}`}>
                Website Lembaga
                <input
                  type="text"
                  maxLength={300}
                  disabled={!kopEditing}
                  value={kopForm.websiteSekolah ?? ""}
                  onChange={(e) => setKopForm({ ...kopForm, websiteSekolah: e.target.value })}
                  className={kopInputClass}
                  placeholder="https://lembaga.pkbm.siput.id"
                />
              </label>
              <div className="grid grid-cols-1 gap-4 sm:col-span-2 sm:grid-cols-2">
                <div className="flex flex-col">
                  <label className={`flex flex-1 flex-col justify-end text-sm font-semibold leading-snug ${isDark ? "text-slate-200" : "text-slate-800"}`}>
                    <span className="break-words">Logo PKBM (Portal &amp; Kop Surat, Maks. 1 MB)</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      disabled={!kopEditing}
                      onChange={(e) => handleKopLogoUpload(e.target.files?.[0])}
                      className={kopInputClass}
                    />
                  </label>
                  <div className="mt-1.5 min-h-[1rem]">
                    {kopForm.logoUrl && kopEditing && (
                      <button
                        type="button"
                        onClick={() => setKopForm({ ...kopForm, logoUrl: null })}
                        className="text-xs font-bold text-rose-600 underline"
                      >
                        Hapus logo PKBM
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex flex-col">
                  <label className={`flex flex-1 flex-col justify-end text-sm font-semibold leading-snug ${isDark ? "text-slate-200" : "text-slate-800"}`}>
                    <span className="break-words">Logo Yayasan (Opsional, Maks. 1 MB)</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      disabled={!kopEditing}
                      onChange={(e) => handleKopYayasanLogoUpload(e.target.files?.[0])}
                      className={kopInputClass}
                    />
                  </label>
                  <div className="mt-1.5 min-h-[1rem]">
                    {kopForm.logoYayasanUrl && kopEditing && (
                      <button
                        type="button"
                        onClick={() => setKopForm({ ...kopForm, logoYayasanUrl: null })}
                        className="text-xs font-bold text-rose-600 underline"
                      >
                        Hapus logo yayasan
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap justify-end gap-2">
              {kopEditing ? (
                <>
                  <button
                    type="button"
                    disabled={kopBusy}
                    onClick={() => {
                      setKopForm(savedKopSnapshot);
                      setKopEditing(false);
                    }}
                    className={`rounded-xl border px-4 py-2.5 text-sm font-bold transition disabled:opacity-50 ${
                      isDark
                        ? "border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
                        : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    Batal
                  </button>
                  <button type="submit" disabled={kopBusy} className="master-primary px-5 py-2.5 disabled:opacity-50">
                    {kopBusy ? "Menyimpan Kop Surat..." : "Simpan Kop Surat & Logo Lembaga"}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setSavedKopSnapshot(kopForm);
                    setKopEditing(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-300 bg-indigo-50 px-5 py-2.5 text-sm font-extrabold text-indigo-800 transition hover:bg-indigo-100 cursor-pointer"
                >
                  <Pencil size={14} aria-hidden="true" />
                  Edit Kop Surat &amp; Profil Lembaga
                </button>
              )}
            </div>
          </form>

          <SchoolCurriculumSettingsCard
            isDark={isDark}
            onSuccess={(msg) => {
              setError("");
              setMessage(msg);
            }}
            onError={(err) => {
              setMessage("");
              setError(err);
            }}
          />
        </div>
      )}

      {(message || error) && (
        <div
          role={error ? "alert" : "status"}
          className={`no-print fixed right-4 bottom-20 z-[60] flex max-w-sm items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-extrabold text-white shadow-lg md:bottom-6 ${
            error ? "border-rose-300 bg-rose-600" : "border-emerald-300 bg-emerald-600"
          }`}
        >
          <span>{error || message}</span>
        </div>
      )}
    </section>
  );
}

type AdvancedSettingsData = {
  serverTime?: string;
  trialStatus?: {
    isTrial: boolean;
    expired: boolean;
    reason: string | null;
    expiresAt: string | null;
  };
  sekolah: {
    id: string;
    nama: string;
    slug: string;
    npsn: string | null;
    status: string;
    plan: string | null;
    normalizedPlan: PlanSlug;
    themeKey: string;
    expiresAt: string | null;
    adminPhone: string | null;
    kelasStandarDibuat: boolean;
    createdAt: string;
  };
  statistik: {
    siswaAktif: number;
    siswaDenganAkun: number;
    guruAktif: number;
    guruDenganAkun: number;
    kelasTotal: number;
    mapelTotal: number;
    tahunAjaranTotal: number;
  };
};

export function SchoolAdvancedSettingsView({
  onOpenTheme,
  onOpenClasses,
}: {
  onOpenTheme: () => void;
  onOpenClasses: () => void;
}) {
  const isDark = useTenantTheme() === "dark";
  const [data, setData] = useState<AdvancedSettingsData | null>(() =>
    getCached<AdvancedSettingsData>("/api/sekolah/pengaturan")
  );
  const [error, setError] = useState("");
  const [copiedPpdb, setCopiedPpdb] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const cached = getCached<AdvancedSettingsData>("/api/sekolah/pengaturan");
    if (cached) setData(cached);
    setError("");
    fetchWithTimeout("/api/sekolah/pengaturan", { signal: controller.signal, cache: "no-store" })
      .then(async (res) => {
        const body: unknown = await res.json().catch(() => null);
        if (!res.ok) {
          if (res.status === 403 && isTenantBlockedPayload(body)) {
            invalidateCache();
            if (!controller.signal.aborted) {
              setData(null);
              setError(readApiErrorMessage(body, "Masa uji coba lembaga telah berakhir. Silakan hubungi admin untuk aktivasi."));
            }
            return;
          }
          throw new Error(readApiErrorMessage(body, "Pengaturan lanjutan belum dapat dimuat."));
        }
        setCached("/api/sekolah/pengaturan", body as AdvancedSettingsData);
        setData(body as AdvancedSettingsData);
      })
      .catch((failure: unknown) => {
        if (!isCallerAborted(failure, controller.signal) && !cached) {
          setError(describeFetchError(failure, "Pengaturan lanjutan belum dapat dimuat."));
        }
      });
    return () => controller.abort();
  }, []);

  const ppdbUrl = data ? `${window.location.origin}/ppdb/${encodeURIComponent(data.sekolah.slug)}` : "";
  const activePlanInfo = data ? getPlanBySlug(data.sekolah.normalizedPlan) : SUBSCRIPTION_PLANS[2];
  const panelClass = isDark
    ? "rounded-2xl border border-slate-700/60 bg-slate-900/75 p-5 text-slate-100"
    : "rounded-2xl border border-white bg-white p-5 text-slate-900";
  const subBoxClass = isDark
    ? "rounded-xl border border-slate-700/60 bg-slate-950/60 p-3.5"
    : "rounded-xl border border-slate-200 bg-slate-50 p-3.5";

  return (
    <section className="dashboard-glass space-y-6 rounded-2xl p-6">
      <DashboardHero
        title="Pengaturan Lanjutan"
        description="Informasi langganan lembaga, status aktivasi akun LMS, tautan subdomain, dan ringkasan struktur kelas."
        badge="Paket Pro"
        action={
          <button type="button" onClick={onOpenTheme} className="dashboard-hero-action">
            <Palette size={17} aria-hidden="true" />
            Atur Tema &amp; Identitas
          </button>
        }
      />

      {error && (
        <p role="alert" className={`mt-4 rounded-xl border p-4 text-sm font-semibold ${isDark ? "border-rose-500/35 bg-rose-950/50 text-rose-200" : "border-transparent bg-rose-50 text-rose-800"}`}>
          {error}
        </p>
      )}

      {!data ? (
        <CardGridSkeleton count={4} columns={2} />
      ) : (
        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <div className={panelClass}>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Globe size={19} className={isDark ? "text-amber-400" : "text-indigo-600"} aria-hidden="true" />
                <h3 className={`text-base font-bold ${isDark ? "text-white" : "text-slate-900"}`}>Profil Tenant &amp; Langganan</h3>
              </div>
              <span
                className={`rounded-full border px-2.5 py-1 text-xs font-extrabold uppercase tracking-wider ${
                  isDark
                    ? "border-amber-400/40 bg-amber-500/15 text-amber-300"
                    : "border-transparent bg-amber-100 text-amber-950"
                }`}
              >
                {activePlanInfo.name}
              </span>
            </div>

            <dl className="mt-4 space-y-2.5 text-sm">
              <div className={`flex justify-between gap-4 border-b pb-2 ${isDark ? "border-slate-800" : "border-slate-100"}`}>
                <dt className={`inline-flex items-center gap-1.5 ${isDark ? "text-slate-400" : "text-slate-600"}`}>
                  Nama Lembaga
                  <Lock size={12} className={isDark ? "text-amber-300" : "text-amber-700"} aria-hidden="true" />
                </dt>
                <dd className={`text-right font-semibold ${isDark ? "text-white" : "text-slate-900"}`}>{data.sekolah.nama}</dd>
              </div>
              <div className={`flex justify-between gap-4 border-b pb-2 ${isDark ? "border-slate-800" : "border-slate-100"}`}>
                <dt className={isDark ? "text-slate-400" : "text-slate-600"}>Subdomain / Slug</dt>
                <dd className={`text-right font-mono font-semibold ${isDark ? "text-amber-300" : "text-indigo-700"}`}>{data.sekolah.slug}</dd>
              </div>
              <div className={`flex justify-between gap-4 border-b pb-2 ${isDark ? "border-slate-800" : "border-slate-100"}`}>
                <dt className={`inline-flex items-center gap-1.5 ${isDark ? "text-slate-400" : "text-slate-600"}`}>
                  NPSN
                  <Lock size={12} className={isDark ? "text-amber-300" : "text-amber-700"} aria-hidden="true" />
                </dt>
                <dd className={`text-right font-mono font-semibold ${isDark ? "text-white" : "text-slate-900"}`}>{data.sekolah.npsn ?? "Belum tercatat"}</dd>
              </div>
              <div className={`flex justify-between gap-4 border-b pb-2 ${isDark ? "border-slate-800" : "border-slate-100"}`}>
                <dt className={isDark ? "text-slate-400" : "text-slate-600"}>Status Layanan</dt>
                <dd className={`text-right font-semibold ${isDark ? "text-emerald-400" : "text-emerald-700"}`}>
                  {data.trialStatus?.isTrial ? `${data.sekolah.status} (Uji Coba)` : data.sekolah.status}
                </dd>
              </div>
              <div className={`flex justify-between gap-4 border-b pb-2 ${isDark ? "border-slate-800" : "border-slate-100"}`}>
                <dt className={isDark ? "text-slate-400" : "text-slate-600"}>Masa Aktif Hingga</dt>
                <dd className={`text-right font-semibold ${isDark ? "text-white" : "text-slate-900"}`}>
                  {data.sekolah.expiresAt
                    ? new Date(data.sekolah.expiresAt).toLocaleDateString("id-ID", {
                        day: "numeric",
                        month: "long",
                        year: "numeric",
                      })
                    : "Aktif Berkelanjutan"}
                </dd>
              </div>
            </dl>

            <div className={`mt-4 rounded-xl border p-3.5 ${isDark ? "border-amber-400/25 bg-slate-950/60" : "border-indigo-100 bg-indigo-50/70"}`}>
              <p className={`text-xs font-bold ${isDark ? "text-amber-300" : "text-indigo-950"}`}>Tautan Formulir PPDB Publik</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <a href={ppdbUrl} className={`min-w-0 flex-1 break-all text-xs font-semibold underline ${isDark ? "text-slate-200" : "text-indigo-700"}`}>
                  {ppdbUrl}
                </a>
                <button
                  type="button"
                  onClick={() => {
                    if (navigator.clipboard?.writeText) {
                      void navigator.clipboard
                        .writeText(ppdbUrl)
                        .then(() => {
                          setCopiedPpdb(true);
                          window.setTimeout(() => setCopiedPpdb(false), 2500);
                        })
                        .catch(() => {});
                    }
                  }}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                    isDark
                      ? "border-slate-700/80 bg-slate-800/80 text-slate-200 hover:border-amber-400/40 hover:text-amber-300"
                      : "border-indigo-200 bg-white text-indigo-900 hover:bg-indigo-50"
                  }`}
                >
                  {copiedPpdb ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
                  {copiedPpdb ? "Tersalin" : "Salin"}
                </button>
              </div>
            </div>
          </div>

          <div className={panelClass}>
            <div className="flex items-center gap-2">
              <Settings2 size={19} className={isDark ? "text-amber-400" : "text-indigo-600"} aria-hidden="true" />
              <h3 className={`text-base font-bold ${isDark ? "text-white" : "text-slate-900"}`}>Kesiapan Akun &amp; Struktur Kelas</h3>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className={subBoxClass}>
                <p className={`text-xs font-bold ${isDark ? "text-slate-400" : "text-slate-600"}`}>Akun LMS Siswa</p>
                <p className={`mt-1 text-xl font-black tabular-nums ${isDark ? "text-white" : "text-slate-900"}`}>
                  {data.statistik.siswaDenganAkun} / {data.statistik.siswaAktif}
                </p>
                <p className={`mt-1 text-xs ${isDark ? "text-slate-400" : "text-slate-600"}`}>Siswa aktif memiliki akun LMS</p>
              </div>
              <div className={subBoxClass}>
                <p className={`text-xs font-bold ${isDark ? "text-slate-400" : "text-slate-600"}`}>Akun LMS Guru</p>
                <p className={`mt-1 text-xl font-black tabular-nums ${isDark ? "text-white" : "text-slate-900"}`}>
                  {data.statistik.guruDenganAkun} / {data.statistik.guruAktif}
                </p>
                <p className={`mt-1 text-xs ${isDark ? "text-slate-400" : "text-slate-600"}`}>Guru aktif memiliki akun LMS</p>
              </div>
              <div className={subBoxClass}>
                <p className={`text-xs font-bold ${isDark ? "text-slate-400" : "text-slate-600"}`}>Kelas &amp; Mapel</p>
                <p className={`mt-1 text-xl font-black tabular-nums ${isDark ? "text-white" : "text-slate-900"}`}>
                  {data.statistik.kelasTotal} Kelas · {data.statistik.mapelTotal} Mapel
                </p>
                <p className={`mt-1 text-xs ${isDark ? "text-slate-400" : "text-slate-600"}`}>{data.statistik.tahunAjaranTotal} Tahun Ajaran</p>
              </div>
              <div className={subBoxClass}>
                <p className={`text-xs font-bold ${isDark ? "text-slate-400" : "text-slate-600"}`}>Struktur Program</p>
                <p className={`mt-1 text-sm font-bold ${isDark ? "text-emerald-400" : "text-emerald-700"}`}>
                  Mandiri per Sekolah
                </p>
                <p className={`mt-1 text-xs ${isDark ? "text-slate-400" : "text-slate-600"}`}>Paket A, Paket B, Paket C</p>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onOpenClasses}
                className="master-primary inline-flex items-center gap-1.5 px-4 py-2.5 text-xs"
              >
                Kelola Kelas
                <ArrowUpRight size={14} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
