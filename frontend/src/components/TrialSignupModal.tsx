import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  CalendarClock,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  MessageSquare,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import { BrandLogo } from "./BrandLogo";
import { describeFetchError, fetchWithTimeout } from "./fetchWithTimeout";
import {
  EMPTY_REGION_SELECTION,
  formatRegionSummary,
  RegionCascadeSelect,
  type RegionSelection,
} from "./RegionCascadeSelect";
import { getPlanBySlug, type PlanSlug } from "./subscriptionPlans";
import { formatEndDateId, previewTrialEndDate, TRIAL_DURATION_DAYS } from "./trialDates";
import { saveLastTenantPortal } from "../utils/tenantSubdomain";

const compactInputClass =
  "mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-[#142137] placeholder:text-slate-400 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-500/20";

type TrialActivationResult = {
  message: string;
  trialDays: number;
  startDate: string;
  endDate: string;
  adminEmail: string;
  adminPassword: string;
  adminPhone?: string;
  subdomain?: string;
  portalUrl: string;
  loginUrl?: string;
  notifications?: {
    whatsappSent?: boolean;
    emailSent?: boolean;
  };
  sekolah: {
    id: string;
    nama: string;
    slug: string;
    npsn?: string | null;
    plan: string;
    expiresAt: string;
  };
};

export function generateSchoolBaseSlug(namaSekolah: string): string {
  const ascii = namaSekolah
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();

  const withoutPrefix = ascii.replace(/^pkbm(?:[\s._-]+|$)/i, "").trim();
  const strippedCandidate = withoutPrefix.replace(/[^a-z0-9]+/g, "");
  if (strippedCandidate.length >= 3) {
    return strippedCandidate.slice(0, 40);
  }

  const fullCandidate = ascii.replace(/[^a-z0-9]+/g, "");
  if (fullCandidate.length >= 3) {
    return fullCandidate.slice(0, 40);
  }

  if (fullCandidate.length > 0) {
    return `pkbm${fullCandidate}`.slice(0, 40);
  }

  return "";
}

function buildSafePortalUrl(slug: string): string {
  const clean = slug.trim().toLowerCase().replace(/[^a-z0-9-]/g, "");
  return clean ? `https://${clean}.pkbm.siput.id` : "https://pkbm.siput.id";
}

function normalizeWaPhoneForLink(raw: string | undefined): string {
  if (!raw) return "";
  const digits = raw.replace(/[^0-9]/g, "");
  if (digits.length < 9 || digits.length > 16) return "";
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  if (digits.startsWith("8")) return `62${digits}`;
  return digits;
}

async function writeTextToClipboard(value: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }
  if (typeof document === "undefined") return false;
  try {
    const textarea = document.createElement("textarea");
    textarea.value = value;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    textarea.style.pointerEvents = "none";
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, value.length);
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

function buildCredentialsShareText(params: {
  schoolName: string;
  portalUrl: string;
  loginUrl: string;
  adminEmail: string;
  adminPassword: string;
  endDateLabel: string;
  trialDays: number;
}): string {
  return [
    `Selamat Datang di SIPUT PKBM!`,
    `Uji Coba Gratis ${params.trialDays} Hari untuk ${params.schoolName} sudah aktif.`,
    "",
    `Portal: ${params.portalUrl}`,
    `Login Admin: ${params.loginUrl}`,
    `Username / Email: ${params.adminEmail}`,
    `Password: ${params.adminPassword}`,
    `Aktif s.d.: ${params.endDateLabel}`,
  ].join("\n");
}

type TrialSignupModalProps = {
  open: boolean;
  onClose: () => void;
  initialPlan?: PlanSlug;
  onSwitchToAnnual?: () => void;
};

export function TrialSignupModal({
  open,
  onClose,
  initialPlan = "pro",
  onSwitchToAnnual,
}: TrialSignupModalProps) {
  const [showPassword, setShowPassword] = useState(false);
  const [showResultPassword, setShowResultPassword] = useState(true);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [clipboardToast, setClipboardToast] = useState<{ kind: "success" | "info"; text: string } | null>(null);
  const [form, setForm] = useState({
    namaSekolah: "",
    npsn: "",
    namaKontak: "",
    emailKontak: "",
    teleponKontak: "",
    password: "",
  });
  const [region, setRegion] = useState<RegionSelection>(EMPTY_REGION_SELECTION);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [trialResult, setTrialResult] = useState<TrialActivationResult | null>(null);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !busy) {
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, busy, onClose]);

  if (!open) return null;

  const activePlan = getPlanBySlug(initialPlan);
  const previewStart = new Date();
  const previewEnd = previewTrialEndDate(previewStart, TRIAL_DURATION_DAYS);
  const autoSlugPreview = generateSchoolBaseSlug(form.namaSekolah);
  const finalSubdomain = trialResult
    ? (trialResult.subdomain || `${trialResult.sekolah.slug}.pkbm.siput.id`)
    : "";
  const safePortalUrl = trialResult ? buildSafePortalUrl(trialResult.sekolah.slug) : "https://pkbm.siput.id";
  const safeLoginUrl = `${safePortalUrl}/login`;
  const credentialsShareText = trialResult
    ? buildCredentialsShareText({
        schoolName: trialResult.sekolah.nama,
        portalUrl: safePortalUrl,
        loginUrl: safeLoginUrl,
        adminEmail: trialResult.adminEmail,
        adminPassword: trialResult.adminPassword,
        endDateLabel: formatEndDateId(trialResult.endDate, true),
        trialDays: trialResult.trialDays,
      })
    : "";
  const waTargetPhone = normalizeWaPhoneForLink(trialResult?.adminPhone);
  const waSelfShareUrl = credentialsShareText
    ? `https://wa.me/${waTargetPhone}?text=${encodeURIComponent(credentialsShareText)}`
    : "";

  async function copyText(key: string, value: string, label: string) {
    const ok = await writeTextToClipboard(value);
    if (ok) {
      setCopiedField(key);
      setClipboardToast({ kind: "success", text: `${label} berhasil disalin ke clipboard.` });
      window.setTimeout(() => {
        setCopiedField((prev) => (prev === key ? null : prev));
      }, 2500);
    } else {
      setClipboardToast({
        kind: "info",
        text: "Browser membatasi salin otomatis. Silakan sorot lalu salin teks secara manual.",
      });
    }
  }

  function handleClose() {
    if (busy) return;
    setError("");
    onClose();
  }

  function handleResetForNewSignup() {
    setTrialResult(null);
    setError("");
    setCopiedField(null);
    setClipboardToast(null);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setClipboardToast(null);
    try {
      const submittedPassword = form.password;
      const submittedPhone = form.teleponKontak.trim();
      const response = await fetchWithTimeout("/api/pendaftaran-sekolah/coba-gratis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          namaSekolah: form.namaSekolah,
          npsn: form.npsn.trim().toUpperCase(),
          wilayah: formatRegionSummary(region),
          provinceId: region.provinceId || null,
          provinceName: region.provinceName || null,
          regencyId: region.regencyId || null,
          regencyName: region.regencyName || null,
          districtId: region.districtId || null,
          districtName: region.districtName || null,
          namaKontak: form.namaKontak,
          emailKontak: form.emailKontak,
          teleponKontak: submittedPhone,
          password: submittedPassword,
          paket: activePlan.planValue,
          plan: activePlan.slug,
        }),
      });
      const data = (await response.json().catch(() => null)) as
        | (Omit<TrialActivationResult, "adminPassword" | "adminPhone"> & { error?: string })
        | null;
      if (!response.ok || !data?.sekolah) {
        throw new Error(data?.error || `Aktivasi uji coba gratis ${TRIAL_DURATION_DAYS} hari belum dapat diproses.`);
      }
      const nextResult: TrialActivationResult = {
        ...data,
        adminPassword: submittedPassword,
        adminPhone: submittedPhone,
      };
      setTrialResult(nextResult);
      setShowResultPassword(true);
      setForm({
        namaSekolah: "",
        npsn: "",
        namaKontak: "",
        emailKontak: "",
        teleponKontak: "",
        password: "",
      });
      setRegion(EMPTY_REGION_SELECTION);

      const nextPortalUrl = buildSafePortalUrl(nextResult.sekolah.slug);
      saveLastTenantPortal({
        slug: nextResult.sekolah.slug,
        nama: nextResult.sekolah.nama,
      });
      const autoCopyPayload = buildCredentialsShareText({
        schoolName: nextResult.sekolah.nama,
        portalUrl: nextPortalUrl,
        loginUrl: `${nextPortalUrl}/login`,
        adminEmail: nextResult.adminEmail,
        adminPassword: submittedPassword,
        endDateLabel: formatEndDateId(nextResult.endDate, true),
        trialDays: nextResult.trialDays,
      });
      const autoCopied = await writeTextToClipboard(autoCopyPayload);
      if (autoCopied) {
        setCopiedField("all");
        setClipboardToast({
          kind: "success",
          text: "Ucapan selamat & informasi akses (Subdomain, Link Login, Email, Password) otomatis tersalin ke clipboard!",
        });
      } else {
        setClipboardToast({
          kind: "info",
          text: "Klik tombol Salin Semua di bawah untuk menyalin Subdomain, Email, dan Password ke clipboard.",
        });
      }
    } catch (failure) {
      setError(describeFetchError(failure, `Aktivasi uji coba gratis ${TRIAL_DURATION_DAYS} hari belum dapat diproses.`));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-3 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="trial-modal-title"
      onClick={handleClose}
    >
      <div
        className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-3xl border border-slate-200/90 bg-white p-5 text-[#142137] shadow-2xl sm:p-6"
        onClick={(event) => event.stopPropagation()}
      >
        {trialResult ? (
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
                  <CheckCircle2 size={22} aria-hidden="true" />
                </div>
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                    Pendaftaran PKBM Berhasil
                  </p>
                  <h2 id="trial-modal-title" className="mt-0.5 text-lg font-extrabold text-[#142137]">
                    Akun &amp; Subdomain Portal Siap Digunakan
                  </h2>
                </div>
              </div>
              <button
                type="button"
                aria-label="Tutup modal"
                onClick={handleClose}
                className="rounded-xl p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <p className="text-xs leading-5 text-slate-600">
              Selamat! Portal <strong>{trialResult.sekolah.nama}</strong> (NPSN:{" "}
              <span className="font-mono font-bold text-slate-800">{trialResult.sekolah.npsn ?? "—"}</span>) sudah aktif.
              Gunakan informasi akses di bawah ini untuk masuk ke dashboard admin lembaga Anda.
            </p>

            {clipboardToast && (
              <div
                role="status"
                aria-live="polite"
                className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold ${
                  clipboardToast.kind === "success"
                    ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                    : "border-sky-200 bg-sky-50 text-sky-900"
                }`}
              >
                <ClipboardCheck size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span>{clipboardToast.text}</span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div
                className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-[11px] font-semibold ${
                  trialResult.notifications?.whatsappSent
                    ? "border-emerald-200 bg-emerald-50/80 text-emerald-800"
                    : "border-slate-200 bg-slate-50 text-slate-700"
                }`}
              >
                <MessageSquare size={14} className="shrink-0" aria-hidden="true" />
                <span>
                  {trialResult.notifications?.whatsappSent
                    ? "Info login terkirim via WhatsApp"
                    : "Simpan / kirim manual via WhatsApp"}
                </span>
              </div>
              <div
                className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-[11px] font-semibold ${
                  trialResult.notifications?.emailSent
                    ? "border-emerald-200 bg-emerald-50/80 text-emerald-800"
                    : "border-slate-200 bg-slate-50 text-slate-700"
                }`}
              >
                <Mail size={14} className="shrink-0" aria-hidden="true" />
                <span>
                  {trialResult.notifications?.emailSent
                    ? "Info login terkirim ke Email"
                    : "Info login tersedia di layar & clipboard"}
                </span>
              </div>
            </div>

            <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/90 p-3.5 text-xs">
              <div className="flex items-center justify-between gap-2 rounded-xl border border-sky-200 bg-white px-3 py-2">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-500">Subdomain Portal Final</p>
                  <p className="mt-0.5 truncate font-mono text-sm font-extrabold text-sky-800">{finalSubdomain}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void copyText("subdomain", safePortalUrl, "Subdomain portal")}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-bold text-slate-700 hover:bg-slate-100"
                >
                  {copiedField === "subdomain" ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                  {copiedField === "subdomain" ? "Tersalin" : "Salin"}
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-white px-3 py-2">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-500">Link Login Admin Sekolah</p>
                  <p className="mt-0.5 truncate font-mono text-xs font-bold text-indigo-800">{safeLoginUrl}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void copyText("loginUrl", safeLoginUrl, "Link login admin")}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-bold text-slate-700 hover:bg-slate-100"
                >
                  {copiedField === "loginUrl" ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                  {copiedField === "loginUrl" ? "Tersalin" : "Salin"}
                </button>
              </div>

              <div className="rounded-xl border border-sky-200/90 bg-sky-50/90 px-3 py-2 text-[11px] leading-4 text-sky-950">
                <span className="font-bold">Penting:</span> Selalu login melalui link subdomain lembaga Anda di atas (
                <span className="font-mono font-bold text-sky-900">{finalSubdomain}/login</span>),{" "}
                <span className="font-semibold">bukan</span> di domain induk{" "}
                <span className="font-mono font-semibold">pkbm.siput.id</span>.
              </div>

              <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-500">Username / Email Admin</p>
                  <p className="mt-0.5 truncate font-mono text-sm font-bold text-slate-900">{trialResult.adminEmail}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void copyText("email", trialResult.adminEmail, "Username / Email admin")}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-bold text-slate-700 hover:bg-slate-100"
                >
                  {copiedField === "email" ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                  {copiedField === "email" ? "Tersalin" : "Salin"}
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-500">Password</p>
                  <p className="mt-0.5 truncate font-mono text-sm font-bold text-slate-900">
                    {showResultPassword ? trialResult.adminPassword : "••••••••••••"}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    aria-label={showResultPassword ? "Sembunyikan password" : "Tampilkan password"}
                    onClick={() => setShowResultPassword((prev) => !prev)}
                    className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-slate-700 hover:bg-slate-100"
                  >
                    {showResultPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => void copyText("password", trialResult.adminPassword, "Password admin")}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-bold text-slate-700 hover:bg-slate-100"
                  >
                    {copiedField === "password" ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                    {copiedField === "password" ? "Tersalin" : "Salin"}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px] text-slate-600">
                <span>Masa aktif uji coba ({trialResult.trialDays} hari):</span>
                <span className="font-bold text-amber-800">{formatEndDateId(trialResult.endDate, true)}</span>
              </div>
            </div>

            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/90 px-3 py-2 text-[11px] leading-4 text-amber-950">
              <ShieldAlert size={14} className="mt-0.5 shrink-0 text-amber-700" aria-hidden="true" />
              <span>Akses otomatis dikunci setelah {trialResult.trialDays} hari apabila belum diperpanjang menjadi langganan resmi.</span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void copyText("all", credentialsShareText, "Semua informasi akses & login")}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-50"
                >
                  {copiedField === "all" ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                  {copiedField === "all" ? "Tersalin ke Clipboard" : "Salin Semua"}
                </button>
                {waSelfShareUrl && (
                  <a
                    href={waSelfShareUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                  >
                    <MessageSquare size={14} aria-hidden="true" />
                    Simpan ke WA
                  </a>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <a
                  href={safePortalUrl}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-sky-300 bg-sky-50 px-3.5 py-2 text-xs font-bold text-sky-900 hover:bg-sky-100"
                >
                  <ExternalLink size={14} aria-hidden="true" />
                  Buka Subdomain
                </a>
                <a
                  href={safeLoginUrl}
                  className="master-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold"
                >
                  Masuk ke Subdomain Saya
                </a>
              </div>
            </div>

            <div className="text-right">
              <button
                type="button"
                onClick={handleResetForNewSignup}
                className="text-[11px] font-semibold text-slate-500 underline-offset-2 hover:text-slate-700 hover:underline"
              >
                Daftarkan lembaga lain
              </button>
            </div>
          </div>
        ) : (
          <div>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <BrandLogo alt="Logo SIPUT PKBM" className="h-9 w-9 rounded-xl" />
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-[#80643a]">
                    SIPUT PKBM · Aktif Instan
                  </p>
                  <h2 id="trial-modal-title" className="text-lg font-extrabold leading-tight text-[#142137] sm:text-xl">
                    Coba Gratis {TRIAL_DURATION_DAYS} Hari
                  </h2>
                </div>
              </div>
              <button
                type="button"
                aria-label="Tutup modal"
                onClick={handleClose}
                className="rounded-xl p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <div className="mt-3.5 rounded-2xl border border-sky-200/90 bg-gradient-to-br from-sky-50 via-white to-indigo-50/70 p-3.5 text-xs text-slate-700">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-sky-700 px-2.5 py-0.5 text-[10px] font-extrabold text-white">
                  <Sparkles size={11} aria-hidden="true" />
                  FULL FITUR PAKET PRO · {TRIAL_DURATION_DAYS} HARI
                </span>
                <span className="inline-flex items-center gap-1 font-bold text-sky-900">
                  <CalendarClock size={13} className="text-sky-700" aria-hidden="true" />
                  Rp 0 s.d. {formatEndDateId(previewEnd)}
                </span>
              </div>
              <p className="mt-2 leading-5 text-slate-700">
                Akses penuh seluruh fitur <strong>Paket Pro</strong> — CBT &amp; AI Generator Soal, E-Raport/Leger/Transkrip (60/40), Bank E-Modul, Keuangan SPP, Akreditasi 8 SNP, Sarpras, dan Asisten AI. Setelah {TRIAL_DURATION_DAYS} hari berakhir, akses terkunci otomatis dan Anda bebas memilih <strong>Paket Basic, Reguler, atau Pro</strong>.
              </p>
            </div>

            <form onSubmit={submit} className="mt-3.5 space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block text-xs font-semibold text-slate-700 sm:col-span-2">
                  <span>
                    Nama sekolah / PKBM{" "}
                    <span className="inline-flex items-center gap-0.5 font-semibold text-amber-700">
                      <Lock size={11} aria-hidden="true" /> Dikunci permanen
                    </span>
                  </span>
                  <input
                    className={compactInputClass}
                    required
                    minLength={3}
                    maxLength={200}
                    placeholder="Contoh: PKBM Al Barokah"
                    value={form.namaSekolah}
                    onChange={(e) => setForm((prev) => ({ ...prev, namaSekolah: e.target.value }))}
                  />
                  <span className="mt-1 block text-[11px] font-normal text-slate-500">
                    {autoSlugPreview ? (
                      <>
                        Subdomain otomatis:{" "}
                        <strong className="font-mono text-sky-800">{autoSlugPreview}.pkbm.siput.id</strong> (sufiks angka otomatis jika sudah terpakai).
                      </>
                    ) : (
                      <>
                        Subdomain portal (<span className="font-mono">*.pkbm.siput.id</span>) dibuat otomatis dari nama PKBM.
                      </>
                    )}
                  </span>
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  <span>
                    NPSN <span className="text-amber-700">(Wajib · Terkunci)</span>
                  </span>
                  <input
                    className={compactInputClass}
                    required
                    autoCapitalize="characters"
                    pattern="([0-9]{8}|[PpKk][0-9]{7})"
                    title="Masukkan 8 angka atau huruf P/K diikuti 7 angka."
                    maxLength={8}
                    placeholder="Contoh: P9988776"
                    value={form.npsn}
                    onChange={(e) => setForm((prev) => ({ ...prev, npsn: e.target.value.toUpperCase() }))}
                  />
                </label>

                <div className="sm:col-span-2">
                  <RegionCascadeSelect
                    value={region}
                    onChange={setRegion}
                    disabled={busy}
                    compact
                    labelClassName="block text-xs font-semibold text-slate-700"
                    selectClassName={compactInputClass}
                  />
                </div>

                <label className="block text-xs font-semibold text-slate-700">
                  Nama penanggung jawab
                  <input
                    className={compactInputClass}
                    required
                    minLength={2}
                    maxLength={120}
                    placeholder="Nama ketua / admin"
                    value={form.namaKontak}
                    onChange={(e) => setForm((prev) => ({ ...prev, namaKontak: e.target.value }))}
                  />
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  Nomor telepon / WhatsApp
                  <input
                    className={compactInputClass}
                    type="tel"
                    required
                    minLength={6}
                    maxLength={30}
                    placeholder="081234567890"
                    value={form.teleponKontak}
                    onChange={(e) => setForm((prev) => ({ ...prev, teleponKontak: e.target.value }))}
                  />
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  Email Login Admin
                  <input
                    className={compactInputClass}
                    type="email"
                    required
                    maxLength={254}
                    placeholder="admin@pkbmanda.sch.id"
                    value={form.emailKontak}
                    onChange={(e) => setForm((prev) => ({ ...prev, emailKontak: e.target.value }))}
                  />
                </label>

                <div>
                  <label htmlFor="trial-modal-password" className="block text-xs font-semibold text-slate-700">
                    Kata Sandi Admin (min. 6)
                  </label>
                  <div className="relative mt-1">
                    <input
                      id="trial-modal-password"
                      type={showPassword ? "text" : "password"}
                      required
                      minLength={6}
                      maxLength={128}
                      autoComplete="new-password"
                      placeholder="Buat kata sandi"
                      value={form.password}
                      onChange={(e) => setForm((prev) => ({ ...prev, password: e.target.value }))}
                      className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-3.5 pr-10 text-sm text-[#142137] placeholder:text-slate-400 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                    />
                    <button
                      type="button"
                      aria-label={showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                      aria-pressed={showPassword}
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-500 hover:text-slate-700"
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>
              </div>

              {error && (
                <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={busy}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0c192d] px-4 py-3 text-sm font-bold text-white transition hover:bg-[#132643] disabled:cursor-not-allowed disabled:opacity-75"
              >
                {busy ? (
                  <Loader2 size={17} className="animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles size={17} aria-hidden="true" />
                )}
                <span>{busy ? `Mengaktifkan uji coba ${TRIAL_DURATION_DAYS} hari...` : `Aktifkan Uji Coba Gratis ${TRIAL_DURATION_DAYS} Hari`}</span>
              </button>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[11px] text-slate-500">
                <span>Nama lembaga &amp; NPSN hanya diinput sekali saat pendaftaran.</span>
                {onSwitchToAnnual ? (
                  <button
                    type="button"
                    onClick={onSwitchToAnnual}
                    className="font-semibold text-sky-700 underline-offset-2 hover:underline"
                  >
                    Daftar langganan tahunan
                  </button>
                ) : (
                  <Link
                    to="/daftar"
                    onClick={handleClose}
                    className="font-semibold text-sky-700 underline-offset-2 hover:underline"
                  >
                    Daftar langganan tahunan
                  </Link>
                )}
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
