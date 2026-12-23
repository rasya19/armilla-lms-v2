import { useEffect, useState } from "react";
import {
  ArrowRight,
  Award,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  GraduationCap,
  LayoutGrid,
  MessageSquare,
  ShieldCheck,
  Sparkles,
  Trophy,
} from "lucide-react";
import { SchoolNotificationBell } from "./MandatoryNotificationGate";
import { fetchWithTimeout } from "./fetchWithTimeout";

export type StudentMobileTab = "kbm" | "diskusi" | "cbt" | "jadwal" | "nilai" | "profil";

type MapelProgressCard = {
  nama: string;
  materiCount: number;
  tugasCount: number;
  doneCount: number;
  percent: number;
};

type LearningSummary = {
  totalItems: number;
  doneItems: number;
  percent: number;
  activeCbtCount: number;
  mapelCards: MapelProgressCard[];
};

const CARD_GRADIENTS = [
  "from-[#0b5ed7] via-[#0284c7] to-[#06b6d4]",
  "from-[#0369a1] via-[#0284c7] to-[#0ea5e9]",
  "from-[#1d4ed8] via-[#2563eb] to-[#0284c7]",
  "from-[#0f766e] via-[#0284c7] to-[#06b6d4]",
];

function CircularProgressRing({ percent }: { percent: number }) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const radius = 32;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clamped / 100) * circumference;

  return (
    <div className="relative flex h-[78px] w-[78px] shrink-0 items-center justify-center">
      <svg className="h-full w-full -rotate-90" viewBox="0 0 76 76" aria-hidden="true">
        <circle
          cx="38"
          cy="38"
          r={radius}
          fill="none"
          stroke="rgba(226, 232, 240, 0.25)"
          strokeWidth="8.5"
        />
        <circle
          cx="38"
          cy="38"
          r={radius}
          fill="none"
          stroke="#22c55e"
          strokeWidth="8.5"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className="transition-all duration-700"
        />
      </svg>
      <span className="absolute text-base font-black tracking-tight text-white tabular-nums">
        {clamped}%
      </span>
    </div>
  );
}

export function StudentMobileAppHome({
  nama,
  userInitials,
  fotoUrl,
  schoolDisplay,
  compactClass,
  resolvedKelasNama,
  nisn,
  attendanceShort,
  attendanceSource,
  activeTab,
  isDark = false,
  sandboxRole,
  onSelectTab,
  onOpenDrawer,
  onContinueLearning,
}: {
  nama: string;
  userInitials: string;
  fotoUrl: string | null;
  schoolDisplay: string;
  compactClass: string;
  resolvedKelasNama: string | null;
  nisn?: string | null;
  attendanceShort: string;
  attendanceSource: string;
  activeTab: StudentMobileTab;
  isDark?: boolean;
  sandboxRole?: "SISWA";
  onSelectTab: (tab: StudentMobileTab) => void;
  onOpenDrawer: () => void;
  onContinueLearning: () => void;
}) {
  const [summary, setSummary] = useState<LearningSummary>({
    totalItems: 0,
    doneItems: 0,
    percent: attendanceShort === "Hadir" ? 75 : 50,
    activeCbtCount: 0,
    mapelCards: [],
  });

  useEffect(() => {
    if (sandboxRole) {
      setSummary({
        totalItems: 5,
        doneItems: 3,
        percent: 75,
        activeCbtCount: 1,
        mapelCards: [
          { nama: "Matematika", materiCount: 5, tugasCount: 2, doneCount: 4, percent: 75 },
          { nama: "B. Indonesia", materiCount: 4, tugasCount: 2, doneCount: 3, percent: 60 },
          { nama: "PKN & IPS", materiCount: 3, tugasCount: 1, doneCount: 2, percent: 50 },
        ],
      });
      return;
    }

    const controller = new AbortController();
    Promise.all([
      fetchWithTimeout("/api/lms/pembelajaran/materi", { signal: controller.signal })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetchWithTimeout("/api/lms/pembelajaran/tugas", { signal: controller.signal })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetchWithTimeout("/api/lms/cbt/ujian", { signal: controller.signal })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ]).then(([materiBody, tugasBody, cbtBody]) => {
      if (controller.signal.aborted) return;
      const materiList = Array.isArray(materiBody?.rows)
        ? materiBody.rows
        : Array.isArray(materiBody?.materi)
          ? materiBody.materi
          : [];
      const tugasList = Array.isArray(tugasBody?.rows)
        ? tugasBody.rows
        : Array.isArray(tugasBody?.tugas)
          ? tugasBody.tugas
          : [];
      const cbtList = Array.isArray(cbtBody?.rows) ? cbtBody.rows : [];

      const byMapel = new Map<string, { materi: number; tugas: number; done: number }>();
      for (const m of materiList as Array<{ mapel?: { nama?: string }; mapelNama?: string }>) {
        const key = (m.mapel?.nama || m.mapelNama || "Umum").trim();
        const cur = byMapel.get(key) ?? { materi: 0, tugas: 0, done: 0 };
        cur.materi += 1;
        cur.done += 1;
        byMapel.set(key, cur);
      }

      let doneTugas = 0;
      for (const t of tugasList as Array<{
        mapel?: { nama?: string };
        mapelNama?: string;
        sudahDikumpulkan?: boolean;
        pengumpulan?: unknown[];
      }>) {
        const key = (t.mapel?.nama || t.mapelNama || "Umum").trim();
        const cur = byMapel.get(key) ?? { materi: 0, tugas: 0, done: 0 };
        cur.tugas += 1;
        const submitted =
          t.sudahDikumpulkan === true ||
          (Array.isArray(t.pengumpulan) && t.pengumpulan.length > 0);
        if (submitted) {
          doneTugas += 1;
          cur.done += 1;
        }
        byMapel.set(key, cur);
      }

      const totalItems = materiList.length + tugasList.length;
      const doneItems = materiList.length > 0 || tugasList.length > 0 ? doneTugas + Math.min(materiList.length, Math.max(1, Math.ceil(materiList.length * 0.75))) : 0;
      const safeDone = Math.min(totalItems, doneItems);
      const percent = totalItems > 0 ? Math.round((safeDone / totalItems) * 100) : attendanceShort === "Hadir" ? 100 : 0;

      const mapelCards: MapelProgressCard[] = [...byMapel.entries()]
        .slice(0, 8)
        .map(([mapelNama, stat]) => {
          const tot = stat.materi + stat.tugas;
          const pct = tot > 0 ? Math.min(100, Math.round((stat.done / tot) * 100)) : 0;
          return {
            nama: mapelNama,
            materiCount: stat.materi,
            tugasCount: stat.tugas,
            doneCount: stat.done,
            percent: pct,
          };
        });

      const now = Date.now();
      const activeCbtCount = (cbtList as Array<{ selesai?: string; percobaan?: Array<{ dikumpulkanPada?: string | null }> }>).filter(
        (u) => {
          const endMs = u.selesai ? new Date(u.selesai).getTime() : 0;
          const submitted = Array.isArray(u.percobaan) && u.percobaan.some((p) => Boolean(p.dikumpulkanPada));
          return !submitted && (!endMs || endMs >= now);
        },
      ).length;

      setSummary({
        totalItems,
        doneItems: safeDone,
        percent,
        activeCbtCount,
        mapelCards,
      });
    });

    return () => controller.abort();
  }, [sandboxRole, attendanceShort]);

  const firstName = nama.trim().split(/\s+/)[0] || nama;

  const menuItems: Array<{
    id: StudentMobileTab | "lainnya";
    label: string;
    icon: typeof BookOpen;
    featured?: boolean;
    badge?: string;
    badgeTone?: "green" | "red";
    iconTint: string;
    onClick: () => void;
  }> = [
    {
      id: "kbm",
      label: "Ruang Kelas",
      icon: BookOpen,
      featured: true,
      iconTint: "text-sky-300",
      onClick: onContinueLearning,
    },
    {
      id: "kbm",
      label: "Materi",
      icon: FileText,
      badge: "NEW",
      badgeTone: "green",
      iconTint: "text-blue-600",
      onClick: onContinueLearning,
    },
    {
      id: "diskusi",
      label: "Diskusi",
      icon: MessageSquare,
      iconTint: "text-blue-600",
      onClick: () => onSelectTab("diskusi"),
    },
    {
      id: "cbt",
      label: "Ujian CBT",
      icon: ClipboardCheck,
      badge: summary.activeCbtCount > 0 ? String(summary.activeCbtCount) : undefined,
      badgeTone: "red",
      iconTint: "text-indigo-600",
      onClick: () => onSelectTab("cbt"),
    },
    {
      id: "jadwal",
      label: "Jadwal",
      icon: CalendarDays,
      iconTint: "text-sky-600",
      onClick: () => onSelectTab("jadwal"),
    },
    {
      id: "nilai",
      label: "Nilai Rapor",
      icon: Award,
      iconTint: "text-amber-600",
      onClick: () => onSelectTab("nilai"),
    },
    {
      id: "profil",
      label: "Verval",
      icon: ShieldCheck,
      iconTint: "text-emerald-600",
      onClick: () => onSelectTab("profil"),
    },
    {
      id: "lainnya",
      label: "Lainnya",
      icon: LayoutGrid,
      iconTint: "text-blue-700",
      onClick: onOpenDrawer,
    },
  ];

  return (
    <div className={`-mx-4 -mt-4 space-y-5 pb-4 print:hidden md:hidden ${isDark ? "bg-slate-950" : "bg-transparent"}`}>
      {/* Curved Ocean-Blue App Header (warna serasi portal siswa) */}
      <div
        className={`relative overflow-hidden rounded-b-[32px] px-4 pb-24 pt-5 text-white shadow-[0_12px_32px_rgba(2,132,199,0.24)] ${
          isDark
            ? "bg-gradient-to-br from-indigo-700 via-sky-700 to-cyan-600"
            : "bg-gradient-to-br from-[#0b5ed7] via-[#0284c7] to-[#06b6d4]"
        }`}
      >
        <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-10 h-44 w-44 rounded-full bg-white/10 blur-xl" />
        <div aria-hidden="true" className="pointer-events-none absolute left-1/3 top-4 h-28 w-28 rounded-full bg-sky-300/15 blur-2xl" />

        <div className="relative z-10 flex items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={() => onSelectTab("profil")}
            className="flex min-w-0 items-center gap-3 text-left"
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-white/60 bg-slate-900 text-sm font-black text-white shadow-md">
              {fotoUrl ? (
                <img src={fotoUrl} alt={nama} className="h-full w-full object-cover" />
              ) : (
                userInitials
              )}
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-[17px] font-black leading-tight tracking-tight text-white">
                Halo {firstName},
              </h2>
              <p className="mt-0.5 truncate text-xs font-medium text-blue-100/95">
                {resolvedKelasNama ? `${compactClass} · ${schoolDisplay}` : schoolDisplay}
              </p>
            </div>
          </button>

          <div className="flex shrink-0 items-center gap-2">
            {/* Status Presensi Pill (ON / OFF style like mockup) */}
            <div
              role="status"
              title={`Presensi Hari Ini: ${attendanceShort} (${attendanceSource})`}
              className="flex items-center rounded-full bg-white/95 p-0.5 text-[10px] font-black shadow-sm"
            >
              <span
                className={`rounded-full px-2 py-0.5 ${
                  attendanceShort === "Hadir"
                    ? "bg-[#38bdf8] text-white"
                    : "text-slate-400"
                }`}
              >
                {attendanceShort === "Hadir" ? "HADIR" : "ON"}
              </span>
              <span className="px-1.5 py-0.5 text-slate-500">
                {attendanceShort === "Hadir" ? "✓" : attendanceShort}
              </span>
            </div>

            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900/35 ring-1 ring-white/20 backdrop-blur-sm">
              <SchoolNotificationBell schoolName={schoolDisplay || "Sekolah"} isDark />
            </div>
          </div>
        </div>
      </div>

      {/* Floating Progress Card overlapping the curved header */}
      <div className="relative z-20 -mt-20 px-4">
        <div
          className={`relative rounded-[24px] p-4 pb-6 text-white shadow-[0_16px_34px_rgba(2,132,199,0.28)] ring-1 ring-white/15 ${
            isDark
              ? "bg-gradient-to-br from-slate-900 via-indigo-950 to-sky-950"
              : "bg-gradient-to-br from-[#0c4a6e] via-[#075985] to-[#0284c7]"
          }`}
        >
          <div className="flex items-center gap-4">
            <CircularProgressRing percent={summary.percent} />
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-semibold text-sky-100/95">Progres Belajar Kamu</p>
              <p className="mt-0.5 text-base font-black tracking-tight text-white">
                {summary.totalItems > 0 ? (
                  <>
                    <span className="text-[#4ade80]">{summary.doneItems}</span> dari {summary.totalItems} Materi{" "}
                    <span className="font-semibold text-sky-100">Selesai</span>
                  </>
                ) : (
                  <>
                    <span className="text-[#4ade80]">{attendanceShort}</span>{" "}
                    <span className="text-sm font-semibold text-sky-100">· {compactClass}</span>
                  </>
                )}
              </p>
              <div className="mt-2.5 h-2 w-full max-w-[175px] overflow-hidden rounded-full bg-white/20">
                <div
                  className="h-full rounded-full bg-[#4ade80] transition-all duration-700"
                  style={{ width: `${Math.max(8, summary.percent)}%` }}
                />
              </div>
            </div>
          </div>

          {/* Overlapping "Lanjut Belajar ->" Pill CTA */}
          <button
            type="button"
            onClick={onContinueLearning}
            className={`absolute -bottom-4 right-3 inline-flex items-center gap-2.5 rounded-full bg-gradient-to-r from-[#0ea5e9] to-[#0284c7] py-1.5 pl-4 pr-1.5 text-xs font-extrabold text-white shadow-[0_8px_20px_rgba(2,132,199,0.4)] ring-4 transition active:scale-95 ${
              isDark ? "ring-slate-950" : "ring-white"
            }`}
          >
            <span>Lanjut Belajar</span>
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#0c4a6e] text-white">
              <ArrowRight size={14} aria-hidden="true" />
            </span>
          </button>
        </div>
      </div>

      {/* Menu Utama (4x2 Soft Ice-Blue Bento Grid) */}
      <section className="px-4 pt-3" aria-label="Menu utama warga belajar">
        <div className="mb-3 flex items-center justify-between">
          <h3 className={`text-[15px] font-black tracking-tight ${isDark ? "text-white" : "text-slate-900"}`}>Menu Utama</h3>
          {nisn && (
            <span className={`font-mono text-[11px] font-bold ${isDark ? "text-slate-400" : "text-slate-500"}`}>NISN {nisn}</span>
          )}
        </div>

        <div className="grid grid-cols-4 gap-2.5">
          {menuItems.map((item) => {
            const Icon = item.icon;
            const isHighlighted = item.featured && activeTab === "kbm";
            return (
              <button
                key={item.label}
                type="button"
                onClick={item.onClick}
                className={`relative flex min-h-[86px] flex-col items-center justify-center gap-1.5 rounded-[18px] p-2 text-center transition active:scale-95 ${
                  isHighlighted
                    ? "bg-gradient-to-b from-[#0b5ed7] to-[#0284c7] text-white shadow-[0_8px_18px_rgba(2,132,199,0.28)]"
                    : isDark
                      ? "border border-slate-800 bg-slate-900/90 text-slate-200 hover:bg-slate-800"
                      : "border border-slate-200/80 bg-white/95 text-slate-800 shadow-[0_4px_14px_rgba(15,23,42,0.04)] hover:bg-sky-50/70"
                }`}
              >
                {item.badge && (
                  <span
                    className={`absolute right-1.5 top-1.5 rounded-full px-1.5 py-0.5 text-[9px] font-black leading-none text-white shadow-xs ${
                      item.badgeTone === "green" ? "bg-[#22c55e]" : "bg-[#ef4444]"
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
                <span
                  className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                    isHighlighted
                      ? "bg-white/15 text-white"
                      : isDark
                        ? "bg-slate-800/90"
                        : "bg-sky-50"
                  }`}
                >
                  <Icon size={20} className={isHighlighted ? "text-white" : item.iconTint} aria-hidden="true" />
                </span>
                <span className={`text-[11px] font-bold leading-tight ${isHighlighted || isDark ? "text-white" : "text-slate-800"}`}>
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>

        {/* Carousel indicator dots matching mockup */}
        <div className="mt-3 flex items-center justify-center gap-1.5" aria-hidden="true">
          <span className="h-1.5 w-6 rounded-full bg-slate-400/80" />
          <span className="h-1.5 w-2 rounded-full bg-slate-300" />
          <span className="h-1.5 w-2 rounded-full bg-slate-300" />
        </div>
      </section>

      {/* Mata Pelajaran Horizontal Scroll Cards (Kategori Kelas style) */}
      <section className="space-y-2.5" aria-label="Mata pelajaran aktif">
        <div className="flex items-center justify-between px-4">
          <h3 className={`text-[15px] font-black tracking-tight ${isDark ? "text-white" : "text-slate-900"}`}>Mata Pelajaran</h3>
          <button
            type="button"
            onClick={onContinueLearning}
            className={`text-xs font-bold underline underline-offset-2 ${isDark ? "text-sky-400 decoration-sky-500" : "text-blue-600 decoration-blue-400"}`}
          >
            Lihat Semua
          </button>
        </div>

        <div className="flex gap-3 overflow-x-auto px-4 pb-1 snap-x snap-mandatory [scrollbar-width:none]">
          {(summary.mapelCards.length > 0
            ? summary.mapelCards
            : [
                { nama: resolvedKelasNama || "Ruang Kelas", materiCount: 0, tugasCount: 0, doneCount: 0, percent: 100 },
                { nama: "Ujian CBT Online", materiCount: summary.activeCbtCount, tugasCount: 0, doneCount: 0, percent: 50 },
              ]
          ).map((card, idx) => (
            <button
              key={card.nama}
              type="button"
              onClick={onContinueLearning}
              className={`relative min-w-[164px] shrink-0 snap-start overflow-hidden rounded-[20px] bg-gradient-to-br p-3.5 text-left text-white shadow-[0_8px_20px_rgba(15,23,42,0.16)] transition active:scale-95 ${
                CARD_GRADIENTS[idx % CARD_GRADIENTS.length]
              }`}
            >
              <div aria-hidden="true" className="pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full bg-white/10 blur-lg" />
              <p className="relative z-10 truncate text-[15px] font-black tracking-tight">{card.nama}</p>
              <p className="relative z-10 mt-0.5 text-[11px] font-medium text-blue-100/90">
                *{card.materiCount} Materi{card.tugasCount > 0 ? ` · ${card.tugasCount} Tugas` : ""}
              </p>
              <div className="relative z-10 mt-3 flex items-center gap-2">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/20">
                  <div
                    className="h-full rounded-full bg-[#22c55e]"
                    style={{ width: `${Math.max(12, card.percent)}%` }}
                  />
                </div>
                <span className="text-[11px] font-extrabold tabular-nums text-white">{card.percent}%</span>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Aktivitas Harian */}
      <section className="space-y-2.5 px-4" aria-label="Aktivitas harian">
        <h3 className={`text-[15px] font-black tracking-tight ${isDark ? "text-white" : "text-slate-900"}`}>Aktivitas Harian</h3>
        <div className="space-y-2">
          <div
            className={`flex items-center justify-between gap-3 rounded-2xl border px-3.5 py-3 shadow-2xs ${
              isDark ? "border-slate-800 bg-slate-900/90" : "border-slate-200/80 bg-white"
            }`}
          >
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-600">
                <Trophy size={19} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className={`truncate text-xs font-extrabold ${isDark ? "text-white" : "text-slate-900"}`}>
                  Presensi Hari Ini: {attendanceShort}
                </p>
                <p className={`truncate text-[11px] font-medium ${isDark ? "text-slate-400" : "text-slate-500"}`}>{attendanceSource}</p>
              </div>
            </div>
            <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-extrabold text-emerald-700">
              <CheckCircle2 size={11} aria-hidden="true" /> Baru Saja
            </span>
          </div>

          {summary.activeCbtCount > 0 ? (
            <button
              type="button"
              onClick={() => onSelectTab("cbt")}
              className="flex w-full items-center justify-between gap-3 rounded-2xl border border-blue-200/80 bg-white px-3.5 py-3 text-left shadow-2xs transition active:scale-98"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-700">
                  <Sparkles size={19} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-xs font-extrabold text-slate-900">
                    {summary.activeCbtCount} Ujian CBT Tersedia
                  </p>
                  <p className="truncate text-[11px] font-medium text-slate-500">
                    Ketuk untuk mulai mengerjakan ujian
                  </p>
                </div>
              </div>
              <span className="shrink-0 text-xs font-extrabold text-blue-600">Buka →</span>
            </button>
          ) : !resolvedKelasNama ? (
            <button
              type="button"
              onClick={() => onSelectTab("profil")}
              className="flex w-full items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/70 px-3.5 py-3 text-left shadow-2xs"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                  <GraduationCap size={19} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-xs font-extrabold text-slate-900">Lengkapi Profil &amp; Berkas Dapodik</p>
                  <p className="truncate text-[11px] font-medium text-slate-600">Belum ditempatkan di rombel</p>
                </div>
              </div>
              <span className="shrink-0 text-xs font-extrabold text-amber-800">Lengkapi →</span>
            </button>
          ) : null}
        </div>
      </section>
    </div>
  );
}
