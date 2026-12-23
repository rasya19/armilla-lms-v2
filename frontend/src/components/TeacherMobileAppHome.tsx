import {
  ArrowRight,
  Award,
  BookOpen,
  ClipboardCheck,
  LayoutGrid,
  Library,
  MessageSquare,
  MonitorCheck,
  Sparkles,
  UserCheck,
  UserRound,
} from "lucide-react";
import { SchoolNotificationBell } from "./MandatoryNotificationGate";

type TeacherViewTarget =
  | "beranda"
  | "materi-tugas"
  | "presensi"
  | "cbt"
  | "raport"
  | "bank-modul"
  | "diskusi"
  | "asisten-ai"
  | "profil";

const CARD_GRADIENTS = [
  "from-[#0f766e] via-[#0d9488] to-[#0284c7]",
  "from-[#115e59] via-[#0f766e] to-[#0369a1]",
  "from-[#047857] via-[#0d9488] to-[#0ea5e9]",
  "from-[#0c4a6e] via-[#0284c7] to-[#0d9488]",
];

function TeacherProgressRing({ percent }: { percent: number }) {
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

export function TeacherMobileAppHome({
  nama,
  fotoUrl,
  schoolDisplay,
  isWaliKelas,
  mapelUtama,
  totalKelas,
  totalSiswa,
  totalMateri,
  totalTugas,
  tugasPerluDikoreksi,
  totalUjianCbt,
  kelasList,
  onNavigate,
  onOpenDrawer,
}: {
  nama: string;
  fotoUrl: string | null;
  schoolDisplay: string;
  isWaliKelas: boolean;
  mapelUtama: string | null;
  totalKelas: number;
  totalSiswa: number;
  totalMateri: number;
  totalTugas: number;
  tugasPerluDikoreksi: number;
  totalUjianCbt: number;
  kelasList: Array<{ id: string; nama: string; totalSiswa?: number }>;
  onNavigate: (target: TeacherViewTarget, requiredPlan?: "reguler" | "pro", label?: string) => void;
  onOpenDrawer: () => void;
}) {
  const firstName = nama.trim().split(/\s+/)[0] || nama;
  const initials = nama
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("") || "GR";

  const gradedPercent =
    totalTugas > 0
      ? Math.max(0, Math.min(100, Math.round(((totalTugas - Math.min(totalTugas, tugasPerluDikoreksi)) / totalTugas) * 100)))
      : 100;

  const menuItems: Array<{
    label: string;
    icon: typeof BookOpen;
    featured?: boolean;
    badge?: string;
    badgeTone?: "green" | "red";
    iconTint: string;
    onClick: () => void;
  }> = [
    {
      label: "KBM & Materi",
      icon: BookOpen,
      featured: true,
      iconTint: "text-sky-300",
      onClick: () => onNavigate("materi-tugas"),
    },
    {
      label: "Presensi",
      icon: UserCheck,
      badge: "AKTIF",
      badgeTone: "green",
      iconTint: "text-emerald-600",
      onClick: () => onNavigate("presensi"),
    },
    {
      label: "Ujian CBT",
      icon: MonitorCheck,
      badge: totalUjianCbt > 0 ? String(totalUjianCbt) : undefined,
      badgeTone: "red",
      iconTint: "text-rose-600",
      onClick: () => onNavigate("cbt", "reguler", "Ujian Online (CBT)"),
    },
    {
      label: "Nilai & Raport",
      icon: Award,
      iconTint: "text-amber-600",
      onClick: () => onNavigate("raport"),
    },
    {
      label: "Bank Modul",
      icon: Library,
      iconTint: "text-sky-600",
      onClick: () => onNavigate("bank-modul"),
    },
    {
      label: "Diskusi",
      icon: MessageSquare,
      iconTint: "text-violet-600",
      onClick: () => onNavigate("diskusi"),
    },
    {
      label: "Profil Guru",
      icon: UserRound,
      iconTint: "text-blue-600",
      onClick: () => onNavigate("profil"),
    },
    {
      label: "Lainnya",
      icon: LayoutGrid,
      iconTint: "text-blue-700",
      onClick: onOpenDrawer,
    },
  ];

  return (
    <div className="-mx-4 -mt-4 space-y-5 bg-transparent pb-4 md:hidden">
      {/* Curved Teal-Ocean App Header (warna asli portal guru) */}
      <div className="relative overflow-hidden rounded-b-[32px] bg-gradient-to-br from-[#0f766e] via-[#0d9488] to-[#0284c7] px-4 pb-24 pt-5 text-white shadow-[0_12px_32px_rgba(13,148,136,0.24)]">
        <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-10 h-44 w-44 rounded-full bg-white/10 blur-xl" />
        <div aria-hidden="true" className="pointer-events-none absolute left-1/3 top-4 h-28 w-28 rounded-full bg-sky-300/15 blur-2xl" />

        <div className="relative z-10 flex items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate("profil")}
            className="flex min-w-0 items-center gap-3 text-left"
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-white/60 bg-slate-900 text-sm font-black text-white shadow-md">
              {fotoUrl ? (
                <img src={fotoUrl} alt={nama} className="h-full w-full object-cover" />
              ) : (
                initials
              )}
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-[17px] font-black leading-tight tracking-tight text-white">
                Halo {firstName},
              </h2>
              <p className="mt-0.5 truncate text-xs font-medium text-blue-100/95">
                {isWaliKelas ? "Wali Kelas & Tutor" : "Guru / Tutor"} · {schoolDisplay}
              </p>
            </div>
          </button>

          <div className="flex shrink-0 items-center gap-2">
            <div className="flex items-center rounded-full bg-white/95 p-0.5 text-[10px] font-black shadow-sm">
              <span className="rounded-full bg-[#38bdf8] px-2 py-0.5 text-white">
                {totalKelas}
              </span>
              <span className="px-1.5 py-0.5 text-slate-600">ROMBEL</span>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900/35 ring-1 ring-white/20 backdrop-blur-sm">
              <SchoolNotificationBell schoolName={schoolDisplay || "Sekolah"} isDark />
            </div>
          </div>
        </div>
      </div>

      {/* Floating Teaching Summary Card */}
      <div className="relative z-20 -mt-20 px-4">
        <div className="relative rounded-[24px] bg-gradient-to-br from-[#115e59] via-[#0f766e] to-[#0369a1] p-4 pb-6 text-white shadow-[0_16px_34px_rgba(15,118,110,0.28)] ring-1 ring-white/15">
          <div className="flex items-center gap-4">
            <TeacherProgressRing percent={gradedPercent} />
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-semibold text-teal-100/95">Ringkasan Mengajar</p>
              <p className="mt-0.5 text-base font-black tracking-tight text-white">
                <span className="text-[#4ade80]">{totalSiswa}</span> Siswa · {totalMateri}{" "}
                <span className="font-semibold text-teal-100">Materi</span>
              </p>
              <div className="mt-2.5 h-2 w-full max-w-[175px] overflow-hidden rounded-full bg-white/20">
                <div
                  className="h-full rounded-full bg-[#4ade80] transition-all duration-700"
                  style={{ width: `${Math.max(10, gradedPercent)}%` }}
                />
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate("presensi")}
            className="absolute -bottom-4 right-3 inline-flex items-center gap-2.5 rounded-full bg-gradient-to-r from-[#14b8a6] to-[#0284c7] py-1.5 pl-4 pr-1.5 text-xs font-extrabold text-white shadow-[0_8px_20px_rgba(13,148,136,0.4)] ring-4 ring-white transition active:scale-95"
          >
            <span>Isi Presensi</span>
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#115e59] text-white">
              <ArrowRight size={14} aria-hidden="true" />
            </span>
          </button>
        </div>
      </div>

      {/* Menu Utama (4x2 Soft Ice-Blue Bento Grid) */}
      <section className="px-4 pt-3" aria-label="Menu utama guru">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-[15px] font-black tracking-tight text-slate-900">Menu Utama</h3>
          {mapelUtama && (
            <span className="max-w-[160px] truncate text-[11px] font-bold text-slate-500">
              {mapelUtama}
            </span>
          )}
        </div>

        <div className="grid grid-cols-4 gap-2.5">
          {menuItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                type="button"
                onClick={item.onClick}
                className={`relative flex min-h-[86px] flex-col items-center justify-center gap-1.5 rounded-[18px] p-2 text-center transition active:scale-95 ${
                  item.featured
                    ? "bg-gradient-to-b from-[#0f766e] to-[#0284c7] text-white shadow-[0_8px_18px_rgba(13,148,136,0.28)]"
                    : "border border-slate-200/80 bg-white/95 text-slate-800 shadow-[0_4px_14px_rgba(15,23,42,0.04)] hover:bg-teal-50/70"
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
                    item.featured ? "bg-white/15 text-white" : "bg-teal-50"
                  }`}
                >
                  <Icon size={20} className={item.featured ? "text-white" : item.iconTint} aria-hidden="true" />
                </span>
                <span className={`text-[11px] font-bold leading-tight ${item.featured ? "text-white" : "text-slate-800"}`}>
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-3 flex items-center justify-center gap-1.5" aria-hidden="true">
          <span className="h-1.5 w-6 rounded-full bg-slate-400/80" />
          <span className="h-1.5 w-2 rounded-full bg-slate-300" />
          <span className="h-1.5 w-2 rounded-full bg-slate-300" />
        </div>
      </section>

      {/* Rombel / Kelas Diampu Horizontal Cards */}
      <section className="space-y-2.5" aria-label="Rombel diampu">
        <div className="flex items-center justify-between px-4">
          <h3 className="text-[15px] font-black tracking-tight text-slate-900">Rombel Diampu</h3>
          <button
            type="button"
            onClick={() => onNavigate("materi-tugas")}
            className="text-xs font-bold text-blue-600 underline decoration-blue-400 underline-offset-2"
          >
            Lihat Semua
          </button>
        </div>

        <div className="flex gap-3 overflow-x-auto px-4 pb-1 snap-x snap-mandatory [scrollbar-width:none]">
          {(kelasList.length > 0
            ? kelasList
            : [{ id: "default", nama: "Semua Rombel", totalSiswa }]
          ).map((kelas, idx) => (
            <button
              key={kelas.id}
              type="button"
              onClick={() => onNavigate("materi-tugas")}
              className={`relative min-w-[164px] shrink-0 snap-start overflow-hidden rounded-[20px] bg-gradient-to-br p-3.5 text-left text-white shadow-[0_8px_20px_rgba(15,23,42,0.16)] transition active:scale-95 ${
                CARD_GRADIENTS[idx % CARD_GRADIENTS.length]
              }`}
            >
              <div aria-hidden="true" className="pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full bg-white/10 blur-lg" />
              <p className="relative z-10 truncate text-[15px] font-black tracking-tight">{kelas.nama}</p>
              <p className="relative z-10 mt-0.5 text-[11px] font-medium text-blue-100/90">
                *{kelas.totalSiswa ?? totalSiswa} Warga Belajar
              </p>
              <div className="relative z-10 mt-3 flex items-center gap-2">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/20">
                  <div className="h-full w-3/4 rounded-full bg-[#22c55e]" />
                </div>
                <span className="text-[11px] font-extrabold text-white">KBM</span>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Aktivitas Harian Tutor */}
      <section className="space-y-2.5 px-4" aria-label="Aktivitas harian tutor">
        <h3 className="text-[15px] font-black tracking-tight text-slate-900">Aktivitas Harian</h3>
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => onNavigate("materi-tugas")}
            className="flex w-full items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-3.5 py-3 text-left shadow-2xs transition active:scale-98"
          >
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-600">
                <ClipboardCheck size={19} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-xs font-extrabold text-slate-900">
                  {tugasPerluDikoreksi} Tugas Perlu Dikoreksi
                </p>
                <p className="truncate text-[11px] font-medium text-slate-500">
                  Total {totalTugas} tugas aktif pada kelas Anda
                </p>
              </div>
            </div>
            <span className="shrink-0 text-xs font-extrabold text-blue-600">Periksa →</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate("cbt", "reguler", "Ujian Online (CBT)")}
            className="flex w-full items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-3.5 py-3 text-left shadow-2xs transition active:scale-98"
          >
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-700">
                <Sparkles size={19} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-xs font-extrabold text-slate-900">
                  {totalUjianCbt} Paket Ujian CBT
                </p>
                <p className="truncate text-[11px] font-medium text-slate-500">
                  Kelola bank soal, jadwal &amp; monitoring
                </p>
              </div>
            </div>
            <span className="shrink-0 text-xs font-extrabold text-blue-600">Kelola →</span>
          </button>
        </div>
      </section>
    </div>
  );
}
