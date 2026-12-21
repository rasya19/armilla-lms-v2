import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Building2,
  CalendarDays,
  Check,
  ClipboardList,
  Eye,
  FileCheck2,
  GraduationCap,
  LayoutDashboard,
  LockKeyhole,
  LogIn,
  Menu,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { HeroVantaBackground } from './LandingHeroVisuals';
import { LandingReviewsMarquee } from './LandingReviewsMarquee';
import { PWAInstallButton } from './PWAInstallButton';
import { ADMIN_WA_DISPLAY, buildAdminWhatsappUrl, SUBSCRIPTION_PLANS, type PlanSlug } from './subscriptionPlans';
import { TrialSignupModal } from './TrialSignupModal';
import { fetchWithTimeout, isCallerAborted } from './fetchWithTimeout';
import {
  getPreferredTheme,
  isThemeKey,
  savePreferredTheme,
  TENANT_THEME_EVENT,
  type ThemeKey,
} from './TenantThemeProvider';

const workflow = [
  {
    name: 'Admin lembaga',
    level: 'Kelola lembaga',
    number: '01',
    description: 'Kelola data warga belajar, rombel Paket A, B, dan C, serta dokumen administrasi dan akreditasi.',
    icon: Building2,
  },
  {
    name: 'Tutor',
    level: 'Siapkan pembelajaran',
    number: '02',
    description: 'Bagikan modul pembelajaran, atur jadwal, dan terbitkan token asesmen atau ujian CBT.',
    icon: BookOpen,
  },
  {
    name: 'Warga belajar',
    level: 'Belajar dan berkembang',
    number: '03',
    description: 'Akses materi, kerjakan ujian, dan lihat rekap hasil belajar serta rapor secara terstruktur.',
    icon: GraduationCap,
  },
];

function LandingProductPreview({ isDark }: { isDark: boolean }) {
  const surface = isDark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-200 bg-white text-slate-900';
  const muted = isDark ? 'text-slate-400' : 'text-slate-500';
  const inset = isDark ? 'border-slate-700 bg-slate-800/60' : 'border-slate-200 bg-slate-50';
  return (
    <div className={`overflow-hidden rounded-2xl border ${surface}`} aria-label="Contoh tampilan dashboard, asesmen CBT, dan rapor PKBM">
      <div className={`flex items-center justify-between gap-3 border-b px-4 py-3 ${isDark ? 'border-slate-700' : 'border-slate-200'}`}>
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-800 text-white"><LayoutDashboard size={16} aria-hidden="true" /></span>
          <div>
            <p className="text-xs font-bold">Dashboard PKBM</p>
            <p className={`text-[11px] ${muted}`}>PKBM Contoh · Admin lembaga</p>
          </div>
        </div>
        <span className={`text-right text-[10px] font-semibold ${muted}`}>Data ilustrasi</span>
      </div>
      <div className="space-y-3 p-4 sm:p-5">
        <div className="flex items-end justify-between gap-2">
          <div>
            <p className={`text-[10px] font-bold uppercase tracking-[0.12em] ${muted}`}>Ringkasan lembaga</p>
            <p className="mt-1 text-sm font-bold">Kegiatan belajar hari ini</p>
          </div>
          <span className={`text-[11px] ${muted}`}>Tahun ajaran 2026/2027</span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {[['Warga belajar', '128'], ['Tutor', '12'], ['Rombel', '9']].map(([label, value]) => (
            <div key={label} className={`min-w-0 rounded-lg border p-2.5 ${inset}`}>
              <p className={`text-[10px] leading-tight ${muted}`}>{label}</p>
              <p className="mt-1 text-lg font-bold tabular-nums">{value}</p>
            </div>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className={`rounded-xl border p-3.5 ${inset}`}>
            <div className="flex items-center gap-2">
              <ClipboardList size={15} className={isDark ? 'text-sky-300' : 'text-sky-700'} aria-hidden="true" />
              <p className="text-xs font-bold">Asesmen CBT</p>
            </div>
            <p className="mt-3 text-xs font-semibold">Bahasa Inggris · Paket C</p>
            <dl className={`mt-2 space-y-1.5 text-[11px] ${muted}`}>
              <div className="flex justify-between gap-2"><dt>Jadwal</dt><dd className="text-right font-semibold tabular-nums">12 Nov 2026 · 09.00</dd></div>
              <div className="flex justify-between gap-2"><dt>Durasi</dt><dd className="font-semibold tabular-nums">90 menit</dd></div>
              <div className="flex justify-between gap-2"><dt>Token</dt><dd className="font-bold tracking-wider tabular-nums">A7B2C9</dd></div>
            </dl>
          </div>
          <div className={`rounded-xl border p-3.5 ${inset}`}>
            <div className="flex items-center gap-2">
              <FileCheck2 size={15} className={isDark ? 'text-emerald-300' : 'text-emerald-700'} aria-hidden="true" />
              <p className="text-xs font-bold">Rekap rapor</p>
            </div>
            <p className={`mt-3 text-[11px] ${muted}`}>Warga belajar · Paket C</p>
            <div className={`mt-2 divide-y text-[11px] ${isDark ? 'divide-slate-700' : 'divide-slate-200'}`}>
              <div className="flex justify-between gap-2 py-1"><span>Bahasa Indonesia</span><strong className="tabular-nums">86</strong></div>
              <div className="flex justify-between gap-2 py-1"><span>Matematika</span><strong className="tabular-nums">82</strong></div>
              <div className="flex justify-between gap-2 py-1"><span>Bahasa Inggris</span><strong className="tabular-nums">88</strong></div>
            </div>
          </div>
        </div>
        <p className={`text-[10px] leading-4 ${muted}`}>Pratinjau ilustratif; tampilan dan fitur menyesuaikan paket lembaga.</p>
      </div>
    </div>
  );
}

type PublicStats = { totalVisitors: number; totalSchools: number };

type LandingThemeStyles = {
  logoBg: string;
  brandSub: string;
  navLink: string;
  mobileMenuBtn: string;
  mobileDrawer: string;
  mobileCta: string;
  themeBarWrap: string;
  themeBarLabel: string;
  themeBtnActive: string;
  themeBtnInactive: string;
  ringBorder: string;
  eyebrow: string;
  eyebrowLine: string;
  heading: string;
  bodyText: string;
  mutedText: string;
  statCard: string;
  statLabel: string;
  statIcon: string;
  statValue: string;
  sparkleIcon: string;
  heroArtShell: string;
  heroArtGradient: string;
  heroArtCircle: string;
  heroArtCaption: string;
  heroArtBadgeText: string;
  heroArrowCircle: string;
  stripAccent: string;
  divider: string;
  featureIcon: string;
  planPopularRing: string;
  planPopularBadge: string;
  planDefaultBadge: string;
  planCheckWrap: string;
  planNote: string;
  footerDot: string;
};

const LANDING_THEMES: Record<ThemeKey, LandingThemeStyles> = {
  dark: {
    logoBg: 'bg-gradient-to-br from-emerald-400 via-lime-400 to-amber-400 text-slate-950 shadow-[0_0_20px_rgba(52,211,153,0.3)]',
    brandSub: 'text-emerald-300/80',
    navLink: 'text-slate-300 hover:text-amber-300',
    mobileMenuBtn: 'border border-slate-700/80 bg-slate-900/70 text-slate-100 hover:bg-slate-800',
    mobileDrawer: 'border-t border-slate-700/60 bg-[#091325]/95 text-slate-200',
    mobileCta: 'text-amber-300',
    themeBarWrap: 'border-b border-slate-400/15 bg-[#081222]/75 backdrop-blur-xl',
    themeBarLabel: 'text-slate-400',
    themeBtnActive: 'border-amber-400/70 bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 shadow-[0_0_16px_rgba(245,158,11,0.35)]',
    themeBtnInactive: 'border-slate-700/80 bg-slate-900/75 text-slate-300 hover:border-slate-500 hover:text-white',
    ringBorder: 'border-amber-400/10',
    eyebrow: 'text-amber-300',
    eyebrowLine: 'bg-amber-400',
    heading: 'text-slate-50',
    bodyText: 'text-slate-300',
    mutedText: 'text-slate-400',
    statCard: 'border-slate-400/18 bg-[#0b1629]/80 backdrop-blur-md',
    statLabel: 'text-amber-300',
    statIcon: 'text-emerald-400',
    statValue: 'text-white',
    sparkleIcon: 'text-amber-400',
    heroArtShell: 'bg-[#081222] border border-slate-700/70',
    heroArtGradient: 'bg-gradient-to-br from-[#0c2c34] via-[#0e1b35] to-[#1a1f36]',
    heroArtCircle: 'border-amber-400/10',
    heroArtCaption: 'text-emerald-300',
    heroArtBadgeText: 'text-slate-300',
    heroArrowCircle: 'border-slate-600/80 bg-slate-900/70 text-amber-300',
    stripAccent: 'text-amber-300',
    divider: 'border-slate-700/70',
    featureIcon: 'text-amber-400',
    planPopularRing: 'ring-2 ring-amber-400/80 shadow-[0_0_32px_rgba(245,158,11,0.18)]',
    planPopularBadge: 'border border-amber-400/50 bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950',
    planDefaultBadge: 'border border-emerald-400/30 bg-emerald-500/15 text-emerald-300',
    planCheckWrap: 'border border-emerald-400/30 bg-emerald-500/15 text-emerald-300',
    planNote: 'text-amber-300',
    footerDot: 'text-amber-400',
  },
  ocean: {
    logoBg: 'bg-gradient-to-br from-sky-700 to-cyan-500 text-white shadow-md shadow-sky-700/25',
    brandSub: 'text-sky-700',
    navLink: 'text-slate-700 hover:text-sky-900',
    mobileMenuBtn: 'text-sky-950 hover:bg-sky-100',
    mobileDrawer: 'border-t border-sky-200/70 bg-white/95 text-sky-950',
    mobileCta: 'text-sky-800',
    themeBarWrap: 'border-b border-sky-200/70 bg-white/70 backdrop-blur-xl',
    themeBarLabel: 'text-sky-800',
    themeBtnActive: 'border-amber-400 bg-gradient-to-r from-amber-400 to-amber-500 text-amber-950 shadow-sm',
    themeBtnInactive: 'border-sky-200 bg-white/80 text-slate-700 hover:border-sky-400 hover:text-sky-950',
    ringBorder: 'border-sky-400/25',
    eyebrow: 'text-sky-800',
    eyebrowLine: 'bg-amber-500',
    heading: 'text-sky-950',
    bodyText: 'text-slate-700',
    mutedText: 'text-slate-600',
    statCard: 'border-white/90 bg-white/75 backdrop-blur-md',
    statLabel: 'text-sky-800',
    statIcon: 'text-sky-700',
    statValue: 'text-sky-950',
    sparkleIcon: 'text-amber-600',
    heroArtShell: 'bg-sky-100',
    heroArtGradient: 'bg-gradient-to-br from-[#d9f3ff] via-[#bae6fd] to-[#fde68a]/65',
    heroArtCircle: 'border-white/35',
    heroArtCaption: 'text-sky-900',
    heroArtBadgeText: 'text-slate-700',
    heroArrowCircle: 'border-sky-900/20 text-sky-900',
    stripAccent: 'text-sky-800',
    divider: 'border-sky-200/80',
    featureIcon: 'text-sky-700',
    planPopularRing: 'ring-2 ring-amber-400/90',
    planPopularBadge: 'bg-gradient-to-r from-amber-400 to-amber-500 text-amber-950',
    planDefaultBadge: 'bg-sky-100 text-sky-900',
    planCheckWrap: 'bg-sky-100 text-sky-700',
    planNote: 'text-sky-900',
    footerDot: 'text-amber-500',
  },
  emerald: {
    logoBg: 'bg-gradient-to-br from-emerald-600 to-teal-500 text-white shadow-md shadow-emerald-600/25',
    brandSub: 'text-emerald-700',
    navLink: 'text-slate-700 hover:text-emerald-900',
    mobileMenuBtn: 'text-emerald-950 hover:bg-emerald-100',
    mobileDrawer: 'border-t border-emerald-200/70 bg-white/95 text-emerald-950',
    mobileCta: 'text-emerald-800',
    themeBarWrap: 'border-b border-emerald-200/70 bg-white/70 backdrop-blur-xl',
    themeBarLabel: 'text-emerald-800',
    themeBtnActive: 'border-emerald-600 bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-sm',
    themeBtnInactive: 'border-emerald-200 bg-white/80 text-slate-700 hover:border-emerald-400 hover:text-emerald-950',
    ringBorder: 'border-emerald-400/25',
    eyebrow: 'text-emerald-800',
    eyebrowLine: 'bg-emerald-600',
    heading: 'text-emerald-950',
    bodyText: 'text-slate-700',
    mutedText: 'text-slate-600',
    statCard: 'border-white/90 bg-white/75 backdrop-blur-md',
    statLabel: 'text-emerald-800',
    statIcon: 'text-emerald-700',
    statValue: 'text-emerald-950',
    sparkleIcon: 'text-emerald-700',
    heroArtShell: 'bg-emerald-100',
    heroArtGradient: 'bg-gradient-to-br from-[#d1fae5] via-[#99f6e4] to-[#a7f3d0]',
    heroArtCircle: 'border-white/35',
    heroArtCaption: 'text-emerald-900',
    heroArtBadgeText: 'text-slate-700',
    heroArrowCircle: 'border-emerald-900/20 text-emerald-900',
    stripAccent: 'text-emerald-800',
    divider: 'border-emerald-200/80',
    featureIcon: 'text-emerald-700',
    planPopularRing: 'ring-2 ring-emerald-500/90',
    planPopularBadge: 'bg-emerald-600 text-white',
    planDefaultBadge: 'bg-emerald-100 text-emerald-900',
    planCheckWrap: 'bg-emerald-100 text-emerald-700',
    planNote: 'text-emerald-900',
    footerDot: 'text-emerald-600',
  },
  sunset: {
    logoBg: 'bg-gradient-to-br from-violet-600 via-fuchsia-600 to-rose-500 text-white shadow-md shadow-fuchsia-600/25',
    brandSub: 'text-violet-700',
    navLink: 'text-slate-700 hover:text-violet-900',
    mobileMenuBtn: 'text-violet-950 hover:bg-violet-100',
    mobileDrawer: 'border-t border-violet-200/70 bg-white/95 text-violet-950',
    mobileCta: 'text-violet-800',
    themeBarWrap: 'border-b border-violet-200/70 bg-white/70 backdrop-blur-xl',
    themeBarLabel: 'text-violet-800',
    themeBtnActive: 'border-violet-600 bg-gradient-to-r from-violet-600 via-fuchsia-600 to-rose-500 text-white shadow-sm',
    themeBtnInactive: 'border-violet-200 bg-white/80 text-slate-700 hover:border-violet-400 hover:text-violet-950',
    ringBorder: 'border-violet-400/25',
    eyebrow: 'text-violet-800',
    eyebrowLine: 'bg-fuchsia-600',
    heading: 'text-violet-950',
    bodyText: 'text-slate-700',
    mutedText: 'text-slate-600',
    statCard: 'border-white/90 bg-white/75 backdrop-blur-md',
    statLabel: 'text-violet-800',
    statIcon: 'text-fuchsia-700',
    statValue: 'text-violet-950',
    sparkleIcon: 'text-fuchsia-700',
    heroArtShell: 'bg-violet-100',
    heroArtGradient: 'bg-gradient-to-br from-[#ede9fe] via-[#fbcfe8] to-[#fed7aa]',
    heroArtCircle: 'border-white/35',
    heroArtCaption: 'text-violet-900',
    heroArtBadgeText: 'text-slate-700',
    heroArrowCircle: 'border-violet-900/20 text-violet-900',
    stripAccent: 'text-violet-800',
    divider: 'border-violet-200/80',
    featureIcon: 'text-violet-700',
    planPopularRing: 'ring-2 ring-fuchsia-500/85',
    planPopularBadge: 'bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white',
    planDefaultBadge: 'bg-violet-100 text-violet-900',
    planCheckWrap: 'bg-violet-100 text-violet-700',
    planNote: 'text-violet-900',
    footerDot: 'text-fuchsia-600',
  },
  violet: {
    logoBg: 'bg-gradient-to-br from-indigo-700 via-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-600/25',
    brandSub: 'text-indigo-700',
    navLink: 'text-slate-700 hover:text-indigo-950',
    mobileMenuBtn: 'text-indigo-950 hover:bg-indigo-100',
    mobileDrawer: 'border-t border-indigo-200/70 bg-white/95 text-indigo-950',
    mobileCta: 'text-indigo-800',
    themeBarWrap: 'border-b border-indigo-200/70 bg-white/70 backdrop-blur-xl',
    themeBarLabel: 'text-indigo-800',
    themeBtnActive: 'border-indigo-600 bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-sm',
    themeBtnInactive: 'border-indigo-200 bg-white/80 text-slate-700 hover:border-indigo-400 hover:text-indigo-950',
    ringBorder: 'border-indigo-400/25',
    eyebrow: 'text-indigo-800',
    eyebrowLine: 'bg-indigo-600',
    heading: 'text-indigo-950',
    bodyText: 'text-slate-700',
    mutedText: 'text-slate-600',
    statCard: 'border-white/90 bg-white/75 backdrop-blur-md',
    statLabel: 'text-indigo-800',
    statIcon: 'text-indigo-700',
    statValue: 'text-indigo-950',
    sparkleIcon: 'text-violet-700',
    heroArtShell: 'bg-indigo-100',
    heroArtGradient: 'bg-gradient-to-br from-[#e0e7ff] via-[#c7d2fe] to-[#ede9fe]',
    heroArtCircle: 'border-white/35',
    heroArtCaption: 'text-indigo-900',
    heroArtBadgeText: 'text-slate-700',
    heroArrowCircle: 'border-indigo-900/20 text-indigo-900',
    stripAccent: 'text-indigo-800',
    divider: 'border-indigo-200/80',
    featureIcon: 'text-indigo-700',
    planPopularRing: 'ring-2 ring-indigo-500/85',
    planPopularBadge: 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white',
    planDefaultBadge: 'bg-indigo-100 text-indigo-900',
    planCheckWrap: 'bg-indigo-100 text-indigo-700',
    planNote: 'text-indigo-900',
    footerDot: 'text-indigo-600',
  },
};

export const LandingPage: React.FC = () => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [stats, setStats] = useState<PublicStats | null>(null);
  const [theme, setTheme] = useState<ThemeKey>(() => getPreferredTheme('ocean'));
  const [trialModalOpen, setTrialModalOpen] = useState(false);
  const [trialModalPlan, setTrialModalPlan] = useState<PlanSlug>('pro');
  const masterClicks = useRef(0);
  const navigate = useNavigate();

  const openTrialModal = (plan: PlanSlug = 'pro') => {
    setTrialModalPlan(plan);
    setTrialModalOpen(true);
    setMenuOpen(false);
  };

  const palette = LANDING_THEMES[theme];

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.tenantTheme = theme;
    return () => {
      if (root.dataset.tenantTheme === theme) {
        delete root.dataset.tenantTheme;
      }
    };
  }, [theme]);

  useEffect(() => {
    function handleThemeSync(event: Event) {
      const custom = event as CustomEvent<unknown>;
      if (isThemeKey(custom.detail)) {
        setTheme(custom.detail);
      }
    }
    window.addEventListener(TENANT_THEME_EVENT, handleThemeSync);
    return () => window.removeEventListener(TENANT_THEME_EVENT, handleThemeSync);
  }, []);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    fetchWithTimeout('/api/public/tema', { signal: controller.signal, cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) return;
        const data: unknown = await response.json();
        if (typeof data === 'object' && data !== null && 'themeKey' in data && isThemeKey(data.themeKey) && active) {
          setTheme(data.themeKey);
          savePreferredTheme(data.themeKey);
        }
      })
      .catch((failure: unknown) => {
        if (!isCallerAborted(failure, controller.signal)) {
          // Keep default/preferred theme silently
        }
      });

    const parseStatsPayload = (data: unknown): PublicStats | null => {
      if (typeof data !== 'object' || data === null) return null;
      const record = data as Record<string, unknown>;
      const totalVisitors = Number(record.totalVisitors);
      const totalSchools = Number(record.totalSchools);
      if (!Number.isFinite(totalVisitors) || !Number.isFinite(totalSchools)) return null;
      return { totalVisitors, totalSchools };
    };

    const VISIT_SESSION_KEY = 'siput_landing_visit_recorded';

    const loadPublicStats = async () => {
      let alreadyRecorded = false;
      try {
        alreadyRecorded = window.sessionStorage.getItem(VISIT_SESSION_KEY) === '1';
        if (!alreadyRecorded) {
          window.sessionStorage.setItem(VISIT_SESSION_KEY, '1');
        }
      } catch {
        // Ignore sessionStorage restrictions
      }

      if (!alreadyRecorded) {
        try {
          const postResponse = await fetchWithTimeout('/api/public/stats', {
            method: 'POST',
            cache: 'no-store',
          });
          if (postResponse.ok) {
            const parsed = parseStatsPayload(await postResponse.json());
            if (parsed) {
              if (active) setStats(parsed);
              return;
            }
          }
        } catch {
          // Fall back to GET below
        }
      }

      try {
        const getResponse = await fetchWithTimeout('/api/public/stats', {
          method: 'GET',
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!getResponse.ok) return;
        const parsed = parseStatsPayload(await getResponse.json());
        if (parsed && active) {
          setStats(parsed);
        }
      } catch (failure: unknown) {
        if (!isCallerAborted(failure, controller.signal)) {
          // Public stats remain graceful fallback "—"
        }
      }
    };

    void loadPublicStats();
    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  const openMasterLogin = () => {
    masterClicks.current += 1;
    if (masterClicks.current === 5) {
      masterClicks.current = 0;
      navigate('/master/login');
    }
  };

  const nav = (
    <>
      <a href="#profil" onClick={() => setMenuOpen(false)} className={`transition ${palette.navLink}`}>Tentang</a>
      <a href="#program" onClick={() => setMenuOpen(false)} className={`transition ${palette.navLink}`}>Fitur</a>
      <a href="#paket" onClick={() => setMenuOpen(false)} className={`transition ${palette.navLink}`}>Paket</a>
      <a href="#kesiapan" onClick={() => setMenuOpen(false)} className={`transition ${palette.navLink}`}>Untuk PKBM</a>
      <a href="#registrasi" onClick={() => setMenuOpen(false)} className={`transition ${palette.navLink}`}>Mitra</a>
    </>
  );

  return (
    <div data-tenant-theme={theme} className="landing-page min-h-screen antialiased">
      <header className="landing-header sticky top-0 z-40">
        <div className="mx-auto flex h-20 max-w-7xl items-center justify-between gap-5 px-5 sm:px-8">
          <a href="#" className="flex items-center gap-3" aria-label="SIPUT PKBM, kembali ke beranda">
            <BrandLogo alt="Logo SIPUT PKBM" className="h-10 w-10 rounded-xl" />
            <span>
              <span className={`block text-sm font-bold tracking-tight sm:text-base ${palette.heading}`}>
                SIPUT PKBM
              </span>
              <span className={`block text-[9px] font-semibold uppercase tracking-[0.18em] ${palette.brandSub}`}>
                Rasyatech Digital Zenith
              </span>
            </span>
          </a>
          <nav aria-label="Navigasi utama" className="hidden items-center gap-7 text-sm font-medium lg:flex">
            {nav}
          </nav>
          <div className="flex items-center gap-2.5">
            <PWAInstallButton
              compact
              className="landing-secondary hidden items-center gap-2 whitespace-nowrap rounded-full px-4 py-2.5 text-sm font-semibold transition sm:inline-flex"
            />
            <Link to="/dinas" className="landing-secondary hidden items-center gap-2 whitespace-nowrap rounded-full px-4 py-2.5 text-sm font-semibold transition xl:flex">
              Portal Dinas
            </Link>
            <Link to="/login" className="landing-secondary hidden items-center gap-2 whitespace-nowrap rounded-full px-5 py-2.5 text-sm font-semibold transition sm:flex">
              <LogIn size={15} /> Masuk Subdomain
            </Link>
            <button
              type="button"
              onClick={() => openTrialModal('pro')}
              className="landing-primary hidden shrink-0 cursor-pointer whitespace-nowrap rounded-full px-5 py-2.5 text-sm font-bold transition md:inline-flex md:items-center md:gap-2"
            >
              <Sparkles size={15} aria-hidden="true" />
              Coba Gratis 7 Hari
            </button>
            <button
              type="button"
              onClick={() => setMenuOpen(!menuOpen)}
              aria-label={menuOpen ? 'Tutup menu' : 'Buka menu'}
              aria-expanded={menuOpen}
              className={`rounded-lg p-2 transition lg:hidden ${palette.mobileMenuBtn}`}
            >
              {menuOpen ? <X size={23} /> : <Menu size={23} />}
            </button>
          </div>
        </div>
        {menuOpen && (
          <nav aria-label="Navigasi seluler" className={`flex flex-col gap-5 px-6 py-6 text-sm font-semibold lg:hidden ${palette.mobileDrawer}`}>
            {nav}
            <PWAInstallButton
              compact
              className="landing-secondary inline-flex w-fit items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition"
            />
            <Link to="/dinas/registrasi" onClick={() => setMenuOpen(false)}>Daftar Akun Dinas</Link>
            <Link to="/dinas/login" onClick={() => setMenuOpen(false)}>Portal Dinas</Link>
            <Link to="/login" onClick={() => setMenuOpen(false)}>Masuk Subdomain</Link>
            <button
              type="button"
              onClick={() => openTrialModal('pro')}
              className={`text-left ${palette.mobileCta}`}
            >
              Coba Gratis 7 Hari <ArrowRight size={15} className="inline" />
            </button>
            <Link to="/daftar" onClick={() => setMenuOpen(false)}>
              Daftar lembaga tahunan
            </Link>
          </nav>
        )}
      </header>

      <main>
        <section className="landing-hero relative overflow-hidden">
          <HeroVantaBackground theme={theme} />
          <div className="relative z-10 mx-auto grid max-w-7xl items-center gap-8 px-5 pb-12 pt-8 sm:px-8 md:pb-14 md:pt-10 lg:grid-cols-[1fr_1.05fr] lg:gap-14">
            <div className="py-2 sm:py-5">
              <span className={`inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.22em] ${palette.eyebrow}`}>
                <span className={`h-px w-8 ${palette.eyebrowLine}`} /> Untuk pendidikan kesetaraan
              </span>
              <h1 className={`mt-4 max-w-2xl text-4xl font-semibold leading-[1.12] tracking-[-0.035em] sm:text-5xl lg:text-[3.4rem] ${palette.heading}`}>
                Kelola <span className="decoration-amber-400 underline decoration-[3px] underline-offset-[7px]">Paket A, B, dan C</span> dalam satu platform.
              </h1>
              <p className={`mt-4 max-w-xl text-base leading-7 ${palette.bodyText}`}>
                Dukung pembelajaran, asesmen CBT, rapor, dan administrasi lembaga kesetaraan yang lebih rapi, dari pengelola hingga warga belajar.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => openTrialModal('pro')}
                  className="landing-primary inline-flex shrink-0 cursor-pointer items-center gap-3 whitespace-nowrap rounded-full px-6 py-3.5 text-sm font-bold transition"
                >
                  <Sparkles size={16} aria-hidden="true" />
                  Coba Gratis 7 Hari
                  <ArrowRight size={17} />
                </button>
                <a href="#paket" className="landing-secondary inline-flex shrink-0 items-center gap-3 whitespace-nowrap rounded-full px-6 py-3.5 text-sm font-semibold transition">
                  Lihat paket langganan
                </a>
              </div>
              <div className={`mt-7 flex flex-wrap items-center justify-between gap-3 border-t pt-5 text-xs ${palette.divider} ${palette.bodyText}`}>
                <span className="inline-flex items-center gap-2.5">
                  <Users size={16} className={palette.featureIcon} /> Untuk pengelola, tutor, dan warga belajar.
                </span>
                <span className={`inline-flex items-center rounded-full border px-3 py-1 text-[11px] font-semibold ${palette.divider} ${palette.stripAccent}`}>
                  Paket A &bull; Paket B &bull; Paket C
                </span>
              </div>
            </div>
            <div className="mx-auto flex w-full max-w-[570px] flex-col gap-4">
              <LandingProductPreview isDark={theme === 'dark'} />
              <div className="relative z-10 grid grid-cols-2 gap-4">
                <div className={`rounded-2xl border p-4 shadow-sm ${palette.statCard}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-[10px] font-bold uppercase tracking-[0.14em] sm:text-[11px] ${palette.statLabel}`}>
                      Total Pengunjung
                    </span>
                    <Eye size={16} className={`shrink-0 ${palette.statIcon}`} />
                  </div>
                  <p className={`mt-2 text-2xl font-bold tracking-tight tabular-nums ${palette.statValue}`} data-testid="stat-visitors">
                    {stats ? stats.totalVisitors.toLocaleString('id-ID') : '—'}
                  </p>
                  <p className={`mt-1 text-xs ${palette.mutedText}`}>Kunjungan ke beranda platform</p>
                </div>
                <div className={`rounded-2xl border p-4 shadow-sm ${palette.statCard}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-[10px] font-bold uppercase tracking-[0.14em] sm:text-[11px] ${palette.statLabel}`}>
                      Lembaga Bergabung
                    </span>
                    <Building2 size={16} className={`shrink-0 ${palette.statIcon}`} />
                  </div>
                  <p className={`mt-2 text-2xl font-bold tracking-tight tabular-nums ${palette.statValue}`} data-testid="stat-schools">
                    {stats ? stats.totalSchools.toLocaleString('id-ID') : '—'}
                  </p>
                  <p className={`mt-1 text-xs ${palette.mutedText}`}>Sekolah &amp; PKBM aktif terdaftar</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="profil" className="scroll-mt-24 px-5 py-8 sm:px-8 md:py-10">
          <div className="glass-panel mx-auto grid max-w-7xl gap-6 rounded-3xl p-6 sm:p-10 md:grid-cols-[.8fr_1.2fr] md:gap-8">
            <div>
              <p className={`text-xs font-bold uppercase tracking-[0.2em] ${palette.eyebrow}`}>Tentang kami</p>
              <h2 className={`mt-3 max-w-md text-3xl font-semibold leading-tight tracking-tight sm:text-5xl ${palette.heading}`}>
                Dibuat untuk keseharian lembaga kesetaraan.
              </h2>
            </div>
            <div className="md:pt-2">
              <p className={`max-w-2xl text-base leading-8 ${palette.bodyText}`}>
                SIPUT PKBM membantu pengelola dan tutor menata kegiatan belajar Paket A, B, dan C, dari pendataan warga belajar hingga pelaporan hasil belajar.
              </p>
              <div className={`mt-6 grid gap-5 border-t pt-5 sm:grid-cols-2 ${palette.divider}`}>
                <div className="flex gap-3">
                  <BookOpen className={`shrink-0 ${palette.featureIcon}`} size={21} />
                  <div>
                    <h3 className={`font-bold ${palette.heading}`}>Pembelajaran lebih terarah</h3>
                    <p className={`mt-1 text-sm leading-6 ${palette.bodyText}`}>
                      Materi, tugas, jadwal, dan asesmen mendukung kegiatan tutor dan warga belajar.
                    </p>
                  </div>
                </div>
                <div className="flex gap-3">
                  <Users className={`shrink-0 ${palette.featureIcon}`} size={21} />
                  <div>
                    <h3 className={`font-bold ${palette.heading}`}>Administrasi lebih tertata</h3>
                    <p className={`mt-1 text-sm leading-6 ${palette.bodyText}`}>
                      Data lembaga, rombel, dan dokumen pelaporan terkelola dalam portal sekolah.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="program" className="scroll-mt-24 px-5 py-8 sm:px-8 md:py-10">
          <div className="mx-auto max-w-7xl">
            <div className="glass-panel flex flex-col justify-between gap-4 rounded-3xl p-6 sm:flex-row sm:items-end sm:p-10">
              <div>
                <p className={`text-xs font-bold uppercase tracking-[0.2em] ${palette.eyebrow}`}>Alur kerja PKBM</p>
                <h2 className={`mt-3 text-3xl font-semibold tracking-tight sm:text-4xl ${palette.heading}`}>
                  Tiga peran, satu perjalanan belajar.
                </h2>
              </div>
              <p className={`max-w-sm text-sm leading-6 ${palette.bodyText}`}>
                Setiap peran memiliki ruang kerja untuk mendukung kegiatan lembaga dan pembelajaran.
              </p>
            </div>
            <div className="mt-5 grid gap-5 md:grid-cols-3">
              {workflow.map((program) => (
                <article key={program.name} className="glass-panel rounded-2xl p-7">
                  <div className="flex items-center justify-between">
                    <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${palette.logoBg}`}>
                      <program.icon size={20} aria-hidden="true" />
                    </span>
                    <span className={`font-mono text-xs font-semibold tracking-widest ${palette.mutedText}`}>
                      {program.number}
                    </span>
                  </div>
                  <p className={`mt-5 text-xs font-bold uppercase tracking-[0.15em] ${palette.eyebrow}`}>
                    {program.level}
                  </p>
                  <h3 className={`mt-2 text-2xl font-semibold ${palette.heading}`}>{program.name}</h3>
                  <p className={`mt-2 min-h-[48px] text-sm leading-6 ${palette.bodyText}`}>{program.description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="kesiapan" className="scroll-mt-24 px-5 py-8 sm:px-8 md:py-10">
          <div className="glass-panel mx-auto max-w-7xl rounded-3xl p-6 sm:p-10">
            <p className={`text-xs font-bold uppercase tracking-[0.2em] ${palette.eyebrow}`}>Untuk kebutuhan PKBM</p>
            <h2 className={`mt-3 max-w-2xl text-3xl font-semibold tracking-tight sm:text-4xl ${palette.heading}`}>
              Dukungan untuk kegiatan dan pelaporan lembaga.
            </h2>
            <div className="mt-7 grid gap-6 md:grid-cols-3">
              {[
                { icon: GraduationCap, title: 'Paket A, B, dan C', text: 'Kelola rombel dan kegiatan belajar untuk jenjang pendidikan kesetaraan.' },
                { icon: Users, title: 'Ruang sesuai peran', text: 'Portal admin, tutor, dan warga belajar mendukung tugas masing-masing.' },
                { icon: CalendarDays, title: 'Dokumen dan pelaporan', text: 'Tata administrasi, rekap belajar, dan dokumen akreditasi sesuai paket lembaga.' },
              ].map(({ icon: Icon, title, text }) => (
                <div key={title} className={`border-t pt-4 ${palette.divider}`}>
                  <Icon size={20} className={palette.featureIcon} aria-hidden="true" />
                  <h3 className={`mt-3 font-bold ${palette.heading}`}>{title}</h3>
                  <p className={`mt-2 text-sm leading-6 ${palette.bodyText}`}>{text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="paket" className="scroll-mt-24 px-5 py-8 sm:px-8 md:py-10">
          <div className="mx-auto max-w-7xl">
            <div className="glass-panel flex flex-col justify-between gap-4 rounded-3xl p-6 sm:flex-row sm:items-end sm:p-10">
              <div>
                <p className={`text-xs font-bold uppercase tracking-[0.2em] ${palette.eyebrow}`}>
                  Pilihan paket langganan
                </p>
                <h2 className={`mt-3 text-3xl font-semibold tracking-tight sm:text-4xl ${palette.heading}`}>
                  Paket sesuai kebutuhan lembaga Anda.
                </h2>
              </div>
              <p className={`max-w-sm text-sm leading-6 ${palette.bodyText}`}>
                Pilih paket langganan untuk memulai pendaftaran lembaga dan aktivasi subdomain sekolah.
              </p>
            </div>
            <div className="mt-5 grid gap-5 md:grid-cols-3">
              {SUBSCRIPTION_PLANS.map((plan) => (
                <article
                  key={plan.slug}
                  className={`glass-panel relative flex flex-col justify-between rounded-3xl p-7 ${
                    plan.popular ? palette.planPopularRing : ''
                  }`}
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className={`text-xs font-bold uppercase tracking-[0.15em] ${palette.eyebrow}`}>
                        {plan.planValue}
                      </span>
                      <span
                        className={`rounded-full px-3 py-1 text-[11px] font-bold ${
                          plan.popular ? palette.planPopularBadge : palette.planDefaultBadge
                        }`}
                      >
                        {plan.badge}
                      </span>
                    </div>
                    <h3 className={`mt-4 text-2xl font-bold ${palette.heading}`}>{plan.name}</h3>
                    <p className={`mt-2 min-h-[48px] text-sm leading-6 ${palette.bodyText}`}>{plan.tagline}</p>
                    <div className={`mt-4 border-y py-4 ${palette.divider}`}>
                      <div className="flex flex-wrap items-baseline gap-1.5">
                        <span className={`text-3xl font-extrabold tracking-tight tabular-nums sm:text-[2rem] ${palette.heading}`}>
                          {plan.price}
                        </span>
                        <span className={`text-sm font-semibold ${palette.mutedText}`}>{plan.period}</span>
                      </div>
                      <p className={`mt-2 text-xs font-semibold ${palette.planNote}`}>{plan.billingNote}</p>
                    </div>
                    <ul className={`mt-5 space-y-2.5 text-sm ${palette.bodyText}`}>
                      {plan.features.map((feature) => (
                        <li key={feature} className="flex items-start gap-2.5">
                          <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${palette.planCheckWrap}`}>
                            <Check size={13} />
                          </span>
                          <span className="leading-5">{feature}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="mt-6 space-y-2.5">
                    <Link
                      to={`/daftar?paket=${plan.slug}`}
                      className={`inline-flex w-full items-center justify-center gap-2 rounded-full px-5 py-3.5 text-sm font-bold transition ${
                        plan.popular ? 'landing-primary' : 'landing-secondary'
                      }`}
                    >
                      Pilih Paket <ArrowRight size={16} />
                    </Link>
                    <button
                      type="button"
                      onClick={() => openTrialModal(plan.slug)}
                      className={`block w-full cursor-pointer text-center text-xs font-bold underline-offset-4 transition hover:underline ${palette.eyebrow}`}
                    >
                      Atau coba gratis 7 hari dulu
                    </button>
                    <a
                      href={buildAdminWhatsappUrl(`Halo Admin SIPUT PKBM, saya tertarik memesan ${plan.name} (${plan.annualPriceLabel}). Mohon info lebih lanjut.`)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block text-center text-xs font-bold text-emerald-700 underline-offset-4 transition hover:underline"
                    >
                      Tanya / Pesan via WA Admin ({ADMIN_WA_DISPLAY})
                    </a>
                  </div>
                </article>
              ))}
            </div>

            <div className="glass-panel mt-5 flex flex-col items-start justify-between gap-4 rounded-2xl px-6 py-5 sm:flex-row sm:items-center">
              <div>
                <p className={`text-sm font-extrabold ${palette.heading}`}>
                  Butuh konsultasi, demo langsung, atau pemesanan paket lembaga?
                </p>
                <p className={`mt-1 text-xs ${palette.bodyText}`}>
                  Hubungi Admin SIPUT PKBM melalui WhatsApp <strong>{ADMIN_WA_DISPLAY}</strong> untuk informasi paket, bantuan migrasi data, maupun top-up kuota AI.
                </p>
              </div>
              <a
                href={buildAdminWhatsappUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex shrink-0 items-center gap-2 rounded-full bg-emerald-600 px-5 py-3 text-xs font-extrabold text-white shadow-sm transition hover:bg-emerald-500"
              >
                Hubungi Admin ({ADMIN_WA_DISPLAY}) <ArrowRight size={15} />
              </a>
            </div>
          </div>
        </section>

        <LandingReviewsMarquee
          eyebrowClass={palette.eyebrow}
          headingClass={palette.heading}
          bodyTextClass={palette.bodyText}
          isDark={theme === 'dark'}
        />

        <section id="registrasi" className="scroll-mt-24 px-5 py-8 sm:px-8 md:py-10">
          <div className="glass-panel mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 rounded-3xl p-7 sm:flex-row sm:items-center sm:p-10">
            <div>
              <p className={`text-xs font-bold uppercase tracking-[0.2em] ${palette.eyebrow}`}>
                Untuk pengelola lembaga
              </p>
              <h2 className={`mt-3 text-3xl font-semibold leading-tight tracking-tight sm:text-4xl ${palette.heading}`}>
                Siapkan portal belajar untuk lembaga Anda.
              </h2>
              <p className={`mt-3 max-w-xl text-sm leading-7 ${palette.bodyText}`}>
                Aktifkan uji coba gratis 7 hari sekarang untuk langsung mencoba portal sekolah, atau daftarkan langganan resmi lembaga Anda.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => openTrialModal('pro')}
                className="landing-primary inline-flex shrink-0 cursor-pointer items-center gap-2.5 whitespace-nowrap rounded-full px-6 py-4 text-sm font-bold transition"
              >
                <Sparkles size={16} aria-hidden="true" />
                Coba Gratis 7 Hari <ArrowRight size={17} />
              </button>
              <Link to="/daftar" className="landing-secondary inline-flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-full px-6 py-4 text-sm font-semibold transition">
                Daftar lembaga
              </Link>
              <Link to="/dinas/registrasi" className="landing-secondary inline-flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-full px-6 py-4 text-sm font-semibold transition">
                Daftar Akun Dinas
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="landing-footer px-5 py-8 sm:px-8">
        <div className="mx-auto flex max-w-7xl flex-col justify-between gap-5 text-xs sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <BrandLogo alt="Logo SIPUT PKBM" className="h-10 w-10 rounded-xl" />
            <div>
              <p className={`text-lg font-bold ${palette.heading}`}>
                SIPUT PKBM<span className={palette.footerDot}>.</span>
              </p>
              <p className={`mt-1 ${palette.bodyText}`}>Rasyatech Digital Zenith — Platform digital untuk lembaga pendidikan kesetaraan.</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Link to="/dinas/registrasi" className="landing-secondary rounded-full px-4 py-2 font-semibold transition">
              Daftar Akun Dinas
            </Link>
            <Link to="/dinas/login" className="landing-secondary rounded-full px-4 py-2 font-semibold transition">
              Portal Dinas
            </Link>
            <button
              type="button"
              onClick={openMasterLogin}
              aria-label="Akses master admin"
              title="Akses master admin"
              className="landing-secondary self-start rounded-full p-3 transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              <LockKeyhole size={18} />
            </button>
          </div>
        </div>
      </footer>
      <TrialSignupModal
        open={trialModalOpen}
        onClose={() => setTrialModalOpen(false)}
        initialPlan={trialModalPlan}
      />
    </div>
  );
};
