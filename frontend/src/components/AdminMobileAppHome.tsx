import {
  ArrowRight,
  Award,
  BookOpen,
  ClipboardCheck,
  GraduationCap,
  LayoutGrid,
  MonitorCheck,
  ShieldCheck,
  UserCheck,
  Users,
  Wallet,
} from "lucide-react";
import { SchoolNotificationBell } from "./MandatoryNotificationGate";

function AdminProgressRing({ percent }: { percent: number }) {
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
          stroke="#4ade80"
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

export function AdminMobileAppHome({
  school,
  planName,
  isDark,
  siswa,
  guru,
  kelas,
  ppdb,
  totalPpdb,
  expiryLabel,
  onSelectData,
  onOpenView,
  onOpenMenu,
}: {
  school: string;
  planName: string;
  isDark: boolean;
  siswa: number;
  guru: number;
  kelas: number;
  ppdb: number;
  totalPpdb: number;
  expiryLabel: string;
  onSelectData: (kind: "siswa" | "guru" | "kelas" | "mapel" | "ppdb") => void;
  onOpenView: (target: "presensi" | "cbt-bank-soal" | "keuangan-spp" | "cek-raport" | "verval-dapodik" | "materi-tugas", requiredPlan?: "reguler" | "pro", label?: string) => void;
  onOpenMenu: () => void;
}) {
  const initials = school
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("") || "AD";

  const readinessScore = [siswa > 0, guru > 0, kelas > 0, true].filter(Boolean).length * 25;

  const menuItems: Array<{
    label: string;
    icon: typeof Users;
    featured?: boolean;
    badge?: string;
    badgeTone?: "green" | "red";
    iconTint: string;
    onClick: () => void;
  }> = [
    {
      label: "Data Siswa",
      icon: Users,
      featured: true,
      iconTint: "text-white",
      onClick: () => onSelectData("siswa"),
    },
    {
      label: "Data Tutor",
      icon: GraduationCap,
      iconTint: "text-violet-600",
      onClick: () => onSelectData("guru"),
    },
    {
      label: "Presensi",
      icon: UserCheck,
      badge: "AKTIF",
      badgeTone: "green",
      iconTint: "text-emerald-600",
      onClick: () => onOpenView("presensi"),
    },
    {
      label: "Ujian CBT",
      icon: MonitorCheck,
      iconTint: "text-rose-600",
      onClick: () => onOpenView("cbt-bank-soal", "reguler", "Ujian Online (CBT)"),
    },
    {
      label: "Rombel",
      icon: BookOpen,
      iconTint: "text-sky-600",
      onClick: () => onSelectData("kelas"),
    },
    {
      label: "E-Raport",
      icon: Award,
      iconTint: "text-amber-600",
      onClick: () => onOpenView("cek-raport", "reguler", "E-Raport & Leger"),
    },
    {
      label: "Kas & SPP",
      icon: Wallet,
      iconTint: "text-amber-600",
      onClick: () => onOpenView("keuangan-spp", "pro", "Keuangan & SPP"),
    },
    {
      label: "Lainnya",
      icon: LayoutGrid,
      iconTint: "text-blue-700",
      onClick: onOpenMenu,
    },
  ];

  const statCards = [
    {
      title: "Siswa Aktif",
      sub: `*${kelas} Rombel Aktif`,
      value: String(siswa),
      gradient: "linear-gradient(135deg, #0b5ed7 0%, #0284c7 60%, #06b6d4 100%)",
      onClick: () => onSelectData("siswa"),
    },
    {
      title: "Guru / Tutor",
      sub: "*Pengajar Aktif",
      value: String(guru),
      gradient: "linear-gradient(135deg, #0369a1 0%, #0284c7 60%, #0ea5e9 100%)",
      onClick: () => onSelectData("guru"),
    },
    {
      title: "PPDB Baru",
      sub: `*${totalPpdb} Total Pendaftar`,
      value: String(ppdb),
      gradient: "linear-gradient(135deg, #0f766e 0%, #0284c7 60%, #06b6d4 100%)",
      onClick: () => onSelectData("ppdb"),
    },
  ];

  return (
    <div className={`-mx-4 -mt-4 space-y-5 pb-4 md:hidden ${isDark ? "bg-slate-950" : "bg-transparent"}`}>
      {/* Curved Ocean-Blue App Header (inline gradient agar tidak tertimpa CSS glass) */}
      <div
        className="relative overflow-hidden rounded-b-[32px] px-4 pb-24 pt-5 text-white shadow-[0_12px_32px_rgba(2,132,199,0.24)]"
        style={{
          background: isDark
            ? "linear-gradient(135deg, #3730a3 0%, #0369a1 55%, #0891b2 100%)"
            : "linear-gradient(135deg, #0b5ed7 0%, #0284c7 52%, #06b6d4 100%)",
        }}
      >
        <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-10 h-44 w-44 rounded-full bg-white/10 blur-xl" />
        <div aria-hidden="true" className="pointer-events-none absolute left-1/3 top-4 h-28 w-28 rounded-full bg-cyan-300/15 blur-2xl" />

        <div className="relative z-10 flex items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={onOpenMenu}
            className="flex min-w-0 items-center gap-3 text-left"
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-white/60 bg-slate-900 text-sm font-black text-white shadow-md">
              {initials}
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-[17px] font-black leading-tight tracking-tight text-white">
                {school}
              </h2>
              <p className="mt-0.5 truncate text-xs font-medium text-sky-100/95">
                Admin PKBM · {planName}
              </p>
            </div>
          </button>

          <div className="flex shrink-0 items-center gap-2">
            <div className="flex items-center rounded-full bg-white/95 p-0.5 text-[10px] font-black shadow-sm">
              <span className="rounded-full bg-[#38bdf8] px-2 py-0.5 text-white">AKTIF</span>
              <span className="px-1.5 py-0.5 text-slate-600">✓</span>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900/35 ring-1 ring-white/20 backdrop-blur-sm">
              <SchoolNotificationBell schoolName={school} isDark />
            </div>
          </div>
        </div>
      </div>

      {/* Floating Operational Summary Card */}
      <div className="relative z-20 -mt-20 px-4">
        <div
          className="relative rounded-[24px] p-4 pb-6 text-white shadow-[0_16px_34px_rgba(2,132,199,0.28)] ring-1 ring-white/15"
          style={{
            background: isDark
              ? "linear-gradient(135deg, #0f172a 0%, #1e1b4b 55%, #0c4a6e 100%)"
              : "linear-gradient(135deg, #0c4a6e 0%, #075985 52%, #0284c7 100%)",
          }}
        >
          <div className="flex items-center gap-4">
            <AdminProgressRing percent={readinessScore} />
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-semibold text-sky-100/95">Operasional Lembaga</p>
              <p className="mt-0.5 text-base font-black tracking-tight text-white">
                <span className="text-[#4ade80]">{siswa}</span> Siswa · {guru}{" "}
                <span className="font-semibold text-sky-100">Tutor</span>
              </p>
              <p className="mt-0.5 truncate text-[11px] font-medium text-sky-100/90">
                {kelas} Rombel · {expiryLabel}
              </p>
              <div className="mt-2 h-2 w-full max-w-[175px] overflow-hidden rounded-full bg-white/20">
                <div
                  className="h-full rounded-full bg-[#4ade80] transition-all duration-700"
                  style={{ width: `${Math.max(15, readinessScore)}%` }}
                />
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onOpenView("presensi")}
            className={`absolute -bottom-4 right-3 inline-flex items-center gap-2.5 rounded-full bg-gradient-to-r from-[#0ea5e9] to-[#0284c7] py-1.5 pl-4 pr-1.5 text-xs font-extrabold text-white shadow-[0_8px_20px_rgba(2,132,199,0.4)] ring-4 transition active:scale-95 ${
              isDark ? "ring-slate-950" : "ring-white"
            }`}
          >
            <span>Rekap Presensi</span>
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#0c4a6e] text-white">
              <ArrowRight size={14} aria-hidden="true" />
            </span>
          </button>
        </div>
      </div>

      {/* Menu Utama Admin (4x2 Bento Grid) */}
      <section className="px-4 pt-3" aria-label="Menu utama admin sekolah">
        <div className="mb-3 flex items-center justify-between">
          <h3 className={`text-[15px] font-black tracking-tight ${isDark ? "text-white" : "text-slate-900"}`}>
            Menu Pengelolaan
          </h3>
          <span className={`text-[11px] font-bold ${isDark ? "text-slate-400" : "text-slate-500"}`}>
            Akses cepat operator
          </span>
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
                    item.featured
                      ? "bg-white/15 text-white"
                      : isDark
                        ? "bg-slate-800/90"
                        : "bg-sky-50"
                  }`}
                >
                  <Icon size={20} className={item.featured ? "text-white" : item.iconTint} aria-hidden="true" />
                </span>
                <span className={`text-[11px] font-bold leading-tight ${item.featured || isDark ? "text-white" : "text-slate-800"}`}>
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

      {/* Ringkasan Statistik Horizontal Cards */}
      <section className="space-y-2.5" aria-label="Ringkasan statistik lembaga">
        <div className="flex items-center justify-between px-4">
          <h3 className={`text-[15px] font-black tracking-tight ${isDark ? "text-white" : "text-slate-900"}`}>
            Ringkasan Lembaga
          </h3>
          <button
            type="button"
            onClick={() => onOpenView("verval-dapodik")}
            className="text-xs font-bold text-sky-600 underline decoration-sky-400 underline-offset-2"
          >
            Verval Dapodik
          </button>
        </div>

        <div className="flex gap-3 overflow-x-auto px-4 pb-1 snap-x snap-mandatory [scrollbar-width:none]">
          {statCards.map((card) => (
            <button
              key={card.title}
              type="button"
              onClick={card.onClick}
              style={{ background: card.gradient }}
              className="relative min-w-[160px] shrink-0 snap-start overflow-hidden rounded-[20px] p-3.5 text-left text-white shadow-[0_8px_20px_rgba(2,132,199,0.2)] transition active:scale-95"
            >
              <div aria-hidden="true" className="pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full bg-white/15 blur-lg" />
              <p className="relative z-10 text-xs font-bold text-sky-100">{card.title}</p>
              <p className="relative z-10 mt-1 text-2xl font-black tabular-nums text-white">{card.value}</p>
              <p className="relative z-10 mt-1 truncate text-[11px] font-medium text-sky-100/95">{card.sub}</p>
            </button>
          ))}
        </div>
      </section>

      {/* Akses Cepat Verval & KBM */}
      <section className="px-4">
        <button
          type="button"
          onClick={() => onOpenView("verval-dapodik")}
          className={`flex w-full items-center justify-between gap-3 rounded-2xl border px-3.5 py-3 text-left shadow-2xs transition active:scale-98 ${
            isDark ? "border-slate-800 bg-slate-900/90" : "border-slate-200/80 bg-white"
          }`}
        >
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <ShieldCheck size={19} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className={`truncate text-xs font-extrabold ${isDark ? "text-white" : "text-slate-900"}`}>
                Verval Dapodik &amp; Berkas BOSP
              </p>
              <p className={`truncate text-[11px] font-medium ${isDark ? "text-slate-400" : "text-slate-500"}`}>
                Kelola kelengkapan berkas warga belajar
              </p>
            </div>
          </div>
          <span className="shrink-0 text-xs font-extrabold text-sky-600">Buka →</span>
        </button>
      </section>
    </div>
  );
}
