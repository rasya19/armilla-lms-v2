import { Suspense, lazy, useEffect, useState } from "react";
import { Link, Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { ArrowLeft, Eye, EyeOff, KeyRound, Mail, ShieldCheck } from "lucide-react";
import { BrandLogo } from "./components/BrandLogo";
import { PortalSpinner } from "./components/DashboardUI";
import {
  clearAuthCache,
  getAuthCache,
  saveAuthCache,
  type MasterAuthCache,
} from "./components/authSessionCache";
import {
  describeFetchError,
  fetchWithTimeout,
  isCallerAborted,
  isTenantBlockedPayload,
  readApiErrorMessage,
  TENANT_BLOCKED_EVENT,
  type TenantBlockedDetail,
} from "./components/fetchWithTimeout";
import { formatEndDateId } from "./components/trialDates";

const LandingPage = lazy(() => import("./components/LandingPage").then((m) => ({ default: m.LandingPage })));
const PublicSchoolPortal = lazy(() => import("./components/PublicSchoolPortal").then((m) => ({ default: m.PublicSchoolPortal })));
const MasterDashboard = lazy(() => import("./components/MasterDashboard").then((m) => ({ default: m.MasterDashboard })));
const SchoolRegistration = lazy(() => import("./components/SchoolRegistration").then((m) => ({ default: m.SchoolRegistration })));
const SchoolHome = lazy(() => import("./components/SchoolAccess").then((m) => ({ default: m.SchoolHome })));
const SchoolLogin = lazy(() => import("./components/SchoolAccess").then((m) => ({ default: m.SchoolLogin })));
const PublicPPDB = lazy(() => import("./components/SchoolForms").then((m) => ({ default: m.PublicPPDB })));
const PublicGuestbookPage = lazy(() => import("./components/PublicGuestbookPage").then((m) => ({ default: m.PublicGuestbookPage })));
const LmsHome = lazy(() => import("./components/LmsAccess").then((m) => ({ default: m.LmsHome })));
const LmsLogin = lazy(() => import("./components/LmsAccess").then((m) => ({ default: m.LmsLogin })));
const DinasHome = lazy(() => import("./components/DinasDashboard").then((m) => ({ default: m.DinasHome })));
const DinasLogin = lazy(() => import("./components/DinasDashboard").then((m) => ({ default: m.DinasLogin })));

function Unavailable({ schoolLogin = false }: { schoolLogin?: boolean }) {
  return <main className="min-h-screen bg-slate-950 px-6 py-24 text-white"><div className="mx-auto max-w-lg"><h1 className="text-3xl font-bold">{schoolLogin ? "Masuk melalui subdomain sekolah" : "Fitur belum tersedia"}</h1><p className="mt-4 leading-7 text-slate-300">{schoolLogin ? "Gunakan alamat login sekolah Anda. Hubungi admin sekolah jika belum mengetahui alamatnya." : "Layanan ini sedang disiapkan dan belum menerima data. Silakan kembali ke halaman utama."}</p><Link className="mt-8 inline-block text-amber-300 underline" to="/">Kembali ke beranda</Link></div></main>;
}

function MasterLogin() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"login" | "forgot">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  // Forgot password / recovery states
  const [recoveryTab, setRecoveryTab] = useState<"email_code" | "recovery_key">("email_code");
  const [capabilities, setCapabilities] = useState<{ emailEnabled: boolean; recoveryKeyEnabled: boolean } | null>(null);
  const [emailCodeSent, setEmailCodeSent] = useState(false);
  const [resetCode, setResetCode] = useState("");
  const [recoveryKey, setRecoveryKey] = useState("");
  const [showRecoveryKey, setShowRecoveryKey] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  useEffect(() => {
    if (mode !== "forgot") return;
    const controller = new AbortController();
    fetchWithTimeout("/api/auth/master/recovery-methods", { signal: controller.signal, cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) return;
        const data = (await res.json()) as { emailEnabled?: boolean; recoveryKeyEnabled?: boolean };
        const caps = {
          emailEnabled: data.emailEnabled === true,
          recoveryKeyEnabled: data.recoveryKeyEnabled === true,
        };
        setCapabilities(caps);
        if (!caps.emailEnabled && caps.recoveryKeyEnabled) {
          setRecoveryTab("recovery_key");
        }
      })
      .catch(() => {
        // Keep default tab silently if capability check fails
      });
    return () => controller.abort();
  }, [mode]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetchWithTimeout("/api/auth/master/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      if (!response.ok) {
        const contentType = response.headers.get("content-type");
        if (!contentType?.includes("application/json")) {
          throw new Error("Server login tidak dapat dihubungi. Pastikan backend berjalan, lalu coba lagi.");
        }
        let message = "Layanan login tidak tersedia. Periksa backend dan coba lagi.";
        try {
          const data: { error?: string } = await response.json();
          if (typeof data.error === "string" && data.error) message = data.error;
        } catch (parseError) {
          console.error("Respons login tidak valid:", parseError);
        }
        throw new Error(message);
      }
      try {
        const data: unknown = await response.json();
        if (typeof data === "object" && data !== null) {
          const payload = data as { nama?: string; peran?: string; token?: string; user?: { nama?: string; peran?: string } };
          if (typeof payload.nama === "string") {
            saveAuthCache<MasterAuthCache>("master", {
              token: payload.token,
              nama: payload.nama,
              peran: payload.peran,
              user: payload.user,
              updatedAt: Date.now(),
            });
          }
        }
      } catch {
        // Ignore optional body parse errors
      }
      setPassword("");
      navigate("/master");
    } catch (failure) {
      setError(describeFetchError(failure, "Layanan login tidak tersedia."));
    } finally {
      setBusy(false);
    }
  }

  async function requestEmailCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetchWithTimeout("/api/auth/master/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = (await response.json().catch(() => null)) as { error?: string; message?: string } | null;
      if (!response.ok) {
        throw new Error(data?.error || "Gagal mengirim kode pemulihan ke email.");
      }
      setEmailCodeSent(true);
      setNotice(
        data?.message ||
          "Jika email terdaftar sebagai Master Admin aktif, kode pemulihan telah dikirim ke email Anda.",
      );
    } catch (failure) {
      setError(describeFetchError(failure, "Gagal mengirim kode pemulihan."));
    } finally {
      setBusy(false);
    }
  }

  async function submitMasterReset(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (newPassword.length < 6) {
      setError("Kata sandi baru minimal 6 karakter.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Konfirmasi kata sandi baru tidak cocok.");
      return;
    }
    setBusy(true);
    try {
      const payload =
        recoveryTab === "recovery_key"
          ? { method: "recovery_key", email, recoveryKey, newPassword }
          : { method: "email_code", email, code: resetCode, newPassword };
      const response = await fetchWithTimeout("/api/auth/master/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await response.json().catch(() => null)) as { error?: string; message?: string } | null;
      if (!response.ok) {
        throw new Error(data?.error || "Gagal memperbarui kata sandi Master Admin.");
      }
      setPassword("");
      setResetCode("");
      setRecoveryKey("");
      setNewPassword("");
      setConfirmPassword("");
      setEmailCodeSent(false);
      setMode("login");
      setNotice(
        data?.message ||
          "Kata sandi Master Admin berhasil diperbarui. Silakan masuk dengan kata sandi baru.",
      );
    } catch (failure) {
      setError(describeFetchError(failure, "Gagal memperbarui kata sandi Master Admin."));
    } finally {
      setBusy(false);
    }
  }

  function openForgotMode() {
    setError("");
    setNotice("");
    setMode("forgot");
  }

  function backToLogin() {
    setError("");
    setNotice("");
    setEmailCodeSent(false);
    setResetCode("");
    setRecoveryKey("");
    setNewPassword("");
    setConfirmPassword("");
    setMode("login");
  }

  return (
    <main className="master-auth glass-login-shell flex min-h-screen items-center justify-center px-5 py-5">
      <div className="master-login glass-login w-full max-w-md rounded-2xl p-6">
        <BrandLogo alt="Logo SIPUT PKBM" className="h-12 w-12 rounded-xl border border-white/15" />
        <p className="master-eyebrow mt-4">SIPUT PKBM / MASTER ADMIN</p>

        {mode === "login" ? (
          <>
            <h1 className="mt-2 text-2xl font-bold text-white">Login Master Admin</h1>
            <p className="mt-2 text-sm leading-6 text-slate-300">
              Masuk menggunakan akun master yang dibuat oleh pengelola sistem.
            </p>
            {notice && (
              <p
                role="status"
                className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3.5 py-2.5 text-sm text-emerald-200"
              >
                <ShieldCheck size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span>{notice}</span>
              </p>
            )}
            <form onSubmit={submit} className="mt-5 space-y-3.5">
              <label className="block text-sm font-semibold text-slate-200">
                Email
                <input
                  className="master-field mt-2 w-full rounded-xl px-4 py-2.5"
                  type="email"
                  autoComplete="username"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </label>
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="master-login-password" className="text-sm font-semibold text-slate-200">
                    Kata sandi
                  </label>
                  <button
                    type="button"
                    onClick={openForgotMode}
                    className="text-xs font-semibold text-indigo-300 underline transition hover:text-indigo-200"
                  >
                    Lupa kata sandi?
                  </button>
                </div>
                <div className="relative mt-2">
                  <input
                    id="master-login-password"
                    className="master-field w-full rounded-xl py-2.5 pl-4 pr-11"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((visible) => !visible)}
                    className="absolute inset-y-0 right-0 flex items-center px-3.5 text-slate-300 transition hover:text-white"
                  >
                    <span aria-hidden="true">{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</span>
                  </button>
                </div>
              </div>
              {error && (
                <p role="alert" className="rounded-xl border border-rose-400/30 bg-rose-500/15 px-3.5 py-2.5 text-sm text-rose-200">
                  {error}
                </p>
              )}
              <button disabled={busy} className="master-primary w-full py-3 disabled:opacity-50">
                {busy ? "Memeriksa..." : "Masuk"}
              </button>
            </form>
            <Link className="mt-4 inline-block text-sm font-semibold text-indigo-200 underline" to="/">
              Kembali ke beranda
            </Link>
          </>
        ) : (
          <>
            <h1 className="mt-2 text-2xl font-bold text-white">Pemulihan Kata Sandi Master</h1>
            <p className="mt-2 text-sm leading-6 text-slate-300">
              Atur ulang kata sandi Master Admin melalui kode email SMTP atau kunci pemulihan server. Semua sesi lama akan dicabut otomatis.
            </p>

            <div className="mt-4 grid grid-cols-2 gap-1.5 rounded-xl border border-white/15 bg-slate-950/50 p-1">
              <button
                type="button"
                onClick={() => {
                  setRecoveryTab("email_code");
                  setError("");
                  setNotice("");
                }}
                className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-bold transition ${
                  recoveryTab === "email_code"
                    ? "bg-indigo-500 text-white shadow-sm"
                    : "text-slate-300 hover:bg-white/10 hover:text-white"
                }`}
              >
                <Mail size={14} aria-hidden="true" />
                <span>Kode Email</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setRecoveryTab("recovery_key");
                  setError("");
                  setNotice("");
                }}
                className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-bold transition ${
                  recoveryTab === "recovery_key"
                    ? "bg-indigo-500 text-white shadow-sm"
                    : "text-slate-300 hover:bg-white/10 hover:text-white"
                }`}
              >
                <KeyRound size={14} aria-hidden="true" />
                <span>Kunci Server</span>
              </button>
            </div>

            {notice && (
              <p
                role="status"
                className="mt-4 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3.5 py-2.5 text-sm text-emerald-200"
              >
                {notice}
              </p>
            )}

            {recoveryTab === "email_code" ? (
              !emailCodeSent ? (
                <form onSubmit={requestEmailCode} className="mt-4 space-y-3.5">
                  <label className="block text-sm font-semibold text-slate-200">
                    Email Master Admin
                    <input
                      className="master-field mt-2 w-full rounded-xl px-4 py-2.5"
                      type="email"
                      autoComplete="username"
                      required
                      placeholder="admin@domain.id"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                    />
                  </label>
                  {capabilities && !capabilities.emailEnabled && (
                    <p className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-3.5 py-2.5 text-xs leading-5 text-amber-200">
                      SMTP email belum aktif di server ini. Anda dapat langsung menggunakan tab{" "}
                      <button
                        type="button"
                        onClick={() => setRecoveryTab("recovery_key")}
                        className="font-bold underline"
                      >
                        Kunci Server
                      </button>{" "}
                      atau menjalankan <code className="rounded bg-black/30 px-1 py-0.5">npm run reset:master</code> di terminal.
                    </p>
                  )}
                  {error && (
                    <p role="alert" className="rounded-xl border border-rose-400/30 bg-rose-500/15 px-3.5 py-2.5 text-sm text-rose-200">
                      {error}
                    </p>
                  )}
                  <button disabled={busy} className="master-primary w-full py-3 disabled:opacity-50">
                    {busy ? "Mengirim kode..." : "Kirim Kode Pemulihan"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEmailCodeSent(true);
                      setError("");
                    }}
                    className="w-full text-center text-xs font-semibold text-indigo-300 underline hover:text-indigo-200"
                  >
                    Sudah menerima kode? Masukkan kode sekarang
                  </button>
                </form>
              ) : (
                <form onSubmit={submitMasterReset} className="mt-4 space-y-3">
                  <label className="block text-sm font-semibold text-slate-200">
                    Email Master Admin
                    <input
                      className="master-field mt-1.5 w-full rounded-xl px-4 py-2.5"
                      type="email"
                      autoComplete="username"
                      required
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                    />
                  </label>
                  <label className="block text-sm font-semibold text-slate-200">
                    Kode Pemulihan (8 karakter dari email)
                    <input
                      className="master-field mt-1.5 w-full rounded-xl px-4 py-2.5 font-mono uppercase tracking-widest"
                      type="text"
                      required
                      maxLength={32}
                      placeholder="XXXX-XXXX"
                      value={resetCode}
                      onChange={(event) => setResetCode(event.target.value)}
                    />
                  </label>
                  <div>
                    <label htmlFor="master-reset-new-pw" className="block text-sm font-semibold text-slate-200">
                      Kata sandi baru
                    </label>
                    <div className="relative mt-1.5">
                      <input
                        id="master-reset-new-pw"
                        className="master-field w-full rounded-xl py-2.5 pl-4 pr-11"
                        type={showNewPassword ? "text" : "password"}
                        autoComplete="new-password"
                        required
                        minLength={6}
                        maxLength={1024}
                        value={newPassword}
                        onChange={(event) => setNewPassword(event.target.value)}
                      />
                      <button
                        type="button"
                        aria-label={showNewPassword ? "Sembunyikan kata sandi baru" : "Tampilkan kata sandi baru"}
                        aria-pressed={showNewPassword}
                        onClick={() => setShowNewPassword((visible) => !visible)}
                        className="absolute inset-y-0 right-0 flex items-center px-3.5 text-slate-300 transition hover:text-white"
                      >
                        <span aria-hidden="true">{showNewPassword ? <EyeOff size={18} /> : <Eye size={18} />}</span>
                      </button>
                    </div>
                  </div>
                  <div>
                    <label htmlFor="master-reset-confirm-pw" className="block text-sm font-semibold text-slate-200">
                      Konfirmasi kata sandi baru
                    </label>
                    <div className="relative mt-1.5">
                      <input
                        id="master-reset-confirm-pw"
                        className="master-field w-full rounded-xl py-2.5 pl-4 pr-11"
                        type={showConfirmPassword ? "text" : "password"}
                        autoComplete="new-password"
                        required
                        minLength={6}
                        maxLength={1024}
                        value={confirmPassword}
                        onChange={(event) => setConfirmPassword(event.target.value)}
                      />
                      <button
                        type="button"
                        aria-label={showConfirmPassword ? "Sembunyikan konfirmasi kata sandi" : "Tampilkan konfirmasi kata sandi"}
                        aria-pressed={showConfirmPassword}
                        onClick={() => setShowConfirmPassword((visible) => !visible)}
                        className="absolute inset-y-0 right-0 flex items-center px-3.5 text-slate-300 transition hover:text-white"
                      >
                        <span aria-hidden="true">{showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}</span>
                      </button>
                    </div>
                  </div>
                  {error && (
                    <p role="alert" className="rounded-xl border border-rose-400/30 bg-rose-500/15 px-3.5 py-2.5 text-sm text-rose-200">
                      {error}
                    </p>
                  )}
                  <button disabled={busy} className="master-primary w-full py-3 disabled:opacity-50">
                    {busy ? "Menyimpan..." : "Simpan Kata Sandi Baru"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEmailCodeSent(false);
                      setError("");
                    }}
                    className="w-full text-center text-xs font-semibold text-indigo-300 underline hover:text-indigo-200"
                  >
                    Kirim ulang kode ke email
                  </button>
                </form>
              )
            ) : (
              <form onSubmit={submitMasterReset} className="mt-4 space-y-3">
                <p className="rounded-xl border border-indigo-400/25 bg-indigo-500/10 px-3.5 py-2.5 text-xs leading-5 text-slate-200">
                  Masukkan nilai <code className="rounded bg-black/30 px-1 py-0.5">MASTER_RECOVERY_KEY</code> (atau{" "}
                  <code className="rounded bg-black/30 px-1 py-0.5">MASTER_PROVISION_SECRET</code>) dari pengaturan Environment Variables server/Vercel Anda.
                </p>
                <label className="block text-sm font-semibold text-slate-200">
                  Email Master Admin
                  <input
                    className="master-field mt-1.5 w-full rounded-xl px-4 py-2.5"
                    type="email"
                    autoComplete="username"
                    required
                    placeholder="admin@domain.id"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                  />
                </label>
                <div>
                  <label htmlFor="master-recovery-key" className="block text-sm font-semibold text-slate-200">
                    Kunci Pemulihan Server
                  </label>
                  <div className="relative mt-1.5">
                    <input
                      id="master-recovery-key"
                      className="master-field w-full rounded-xl py-2.5 pl-4 pr-11"
                      type={showRecoveryKey ? "text" : "password"}
                      autoComplete="off"
                      required
                      minLength={16}
                      placeholder="Minimal 16 karakter"
                      value={recoveryKey}
                      onChange={(event) => setRecoveryKey(event.target.value)}
                    />
                    <button
                      type="button"
                      aria-label={showRecoveryKey ? "Sembunyikan kunci pemulihan" : "Tampilkan kunci pemulihan"}
                      aria-pressed={showRecoveryKey}
                      onClick={() => setShowRecoveryKey((visible) => !visible)}
                      className="absolute inset-y-0 right-0 flex items-center px-3.5 text-slate-300 transition hover:text-white"
                    >
                      <span aria-hidden="true">{showRecoveryKey ? <EyeOff size={18} /> : <Eye size={18} />}</span>
                    </button>
                  </div>
                </div>
                <div>
                  <label htmlFor="master-key-new-pw" className="block text-sm font-semibold text-slate-200">
                    Kata sandi baru
                  </label>
                  <div className="relative mt-1.5">
                    <input
                      id="master-key-new-pw"
                      className="master-field w-full rounded-xl py-2.5 pl-4 pr-11"
                      type={showNewPassword ? "text" : "password"}
                      autoComplete="new-password"
                      required
                      minLength={6}
                      maxLength={1024}
                      value={newPassword}
                      onChange={(event) => setNewPassword(event.target.value)}
                    />
                    <button
                      type="button"
                      aria-label={showNewPassword ? "Sembunyikan kata sandi baru" : "Tampilkan kata sandi baru"}
                      aria-pressed={showNewPassword}
                      onClick={() => setShowNewPassword((visible) => !visible)}
                      className="absolute inset-y-0 right-0 flex items-center px-3.5 text-slate-300 transition hover:text-white"
                    >
                      <span aria-hidden="true">{showNewPassword ? <EyeOff size={18} /> : <Eye size={18} />}</span>
                    </button>
                  </div>
                </div>
                <div>
                  <label htmlFor="master-key-confirm-pw" className="block text-sm font-semibold text-slate-200">
                    Konfirmasi kata sandi baru
                  </label>
                  <div className="relative mt-1.5">
                    <input
                      id="master-key-confirm-pw"
                      className="master-field w-full rounded-xl py-2.5 pl-4 pr-11"
                      type={showConfirmPassword ? "text" : "password"}
                      autoComplete="new-password"
                      required
                      minLength={6}
                      maxLength={1024}
                      value={confirmPassword}
                      onChange={(event) => setConfirmPassword(event.target.value)}
                    />
                    <button
                      type="button"
                      aria-label={showConfirmPassword ? "Sembunyikan konfirmasi kata sandi" : "Tampilkan konfirmasi kata sandi"}
                      aria-pressed={showConfirmPassword}
                      onClick={() => setShowConfirmPassword((visible) => !visible)}
                      className="absolute inset-y-0 right-0 flex items-center px-3.5 text-slate-300 transition hover:text-white"
                    >
                      <span aria-hidden="true">{showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}</span>
                    </button>
                  </div>
                </div>
                {error && (
                  <p role="alert" className="rounded-xl border border-rose-400/30 bg-rose-500/15 px-3.5 py-2.5 text-sm text-rose-200">
                    {error}
                  </p>
                )}
                <button disabled={busy} className="master-primary w-full py-3 disabled:opacity-50">
                  {busy ? "Memproses reset..." : "Reset Kata Sandi Master"}
                </button>
              </form>
            )}

            <button
              type="button"
              onClick={backToLogin}
              className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-200 underline hover:text-white"
            >
              <ArrowLeft size={15} aria-hidden="true" />
              <span>Kembali ke halaman login</span>
            </button>
          </>
        )}
      </div>
    </main>
  );
}

function MasterHome() {
  const initialCache = getAuthCache<MasterAuthCache>("master");
  const [name, setName] = useState<string | null>(() => initialCache?.nama ?? null);
  const [status, setStatus] = useState<"loading" | "ready" | "unauthorized" | "error">(() => (initialCache ? "ready" : "loading"));
  const [error, setError] = useState("");
  const navigate = useNavigate();

  useEffect(() => {
    const controller = new AbortController();
    fetchWithTimeout("/api/auth/master/session", { signal: controller.signal })
      .then(async (response) => {
        if (response.status === 401) {
          clearAuthCache("master");
          setStatus("unauthorized");
          return;
        }
        if (!response.ok) throw new Error("Gagal memeriksa sesi.");
        const data = (await response.json()) as { nama?: string; peran?: string };
        if (typeof data.nama === "string") {
          setName(data.nama);
          saveAuthCache<MasterAuthCache>("master", {
            token: initialCache?.token,
            nama: data.nama,
            peran: data.peran,
            updatedAt: Date.now(),
          });
        }
        setStatus("ready");
      })
      .catch((failure) => {
        if (!isCallerAborted(failure, controller.signal)) {
          if (!initialCache) {
            setError(describeFetchError(failure, "Layanan sesi tidak tersedia."));
            setStatus("error");
          } else {
            setError(describeFetchError(failure, "Gagal memvalidasi ulang sesi di latar belakang."));
          }
        }
      });
    return () => controller.abort();
  }, []);

  async function logout() {
    setError("");
    try {
      const response = await fetchWithTimeout("/api/auth/master/logout", { method: "POST" });
      if (!response.ok) throw new Error("Gagal keluar. Silakan coba kembali.");
      clearAuthCache("master");
      navigate("/");
    } catch (failure) {
      setError(describeFetchError(failure, "Gagal keluar."));
    }
  }

  if (status === "unauthorized") return <Navigate to="/master/login" replace />;
  if (status === "loading") return <PortalSpinner label="Memuat dashboard" />;
  if (status !== "ready") return <main className="min-h-screen bg-slate-950 p-10 text-white">{error || "Layanan sesi tidak tersedia. Muat ulang halaman untuk mencoba kembali."}</main>;
  return <MasterDashboard name={name || "Master Admin"} error={error} onLogout={logout} />;
}

function AppRoutes() {
  return (
    <Suspense fallback={<PortalSpinner label="Memuat halaman" />}>
      <Routes><Route path="/" element={<LandingPage />} /><Route path="/daftar" element={<SchoolRegistration />} /><Route path="/login" element={<SchoolLogin />} /><Route path="/sekolah" element={<SchoolHome />} /><Route path="/lms/login" element={<LmsLogin />} /><Route path="/lms" element={<LmsHome />} /><Route path="/ppdb/:slug" element={<PublicPPDB />} /><Route path="/buku-tamu/:slug" element={<PublicGuestbookPage />} /><Route path="/dinas/login" element={<DinasLogin />} /><Route path="/dinas" element={<DinasHome />} /><Route path="/dinas/berita-acara" element={<DinasHome />} /><Route path="/dinas/arsip-berita-acara" element={<DinasHome />} /><Route path="/master/login" element={<MasterLogin />} /><Route path="/master" element={<MasterHome />} /><Route path="*" element={<Unavailable />} /></Routes>
    </Suspense>
  );
}

export default function App() {
  const hostname = window.location.hostname.toLowerCase();
  const baseDomains = ["pkbm.siput.id", "rsch.my.id"];
  const matchedBase = baseDomains.find(
    (domain) => hostname === domain || hostname === `www.${domain}` || hostname.endsWith(`.${domain}`),
  );
  const mainDomain = !!matchedBase && (hostname === matchedBase || hostname === `www.${matchedBase}`);
  const schoolDomain = !!matchedBase && !mainDomain;
  const subdomainSlug = schoolDomain && matchedBase ? hostname.slice(0, -(matchedBase.length + 1)) : "";
  const [status, setStatus] = useState<"ready" | "missing">("ready");
  const [missingInfo, setMissingInfo] = useState<{ code?: string; error?: string; message?: string; expiresAt?: string | null } | null>(null);
  const [contextWarning, setContextWarning] = useState("");

  useEffect(() => {
    if (!schoolDomain) return;
    const controller = new AbortController();
    fetchWithTimeout("/api/tenant/context", { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        if (response.status === 404 || response.status === 403) {
          const errBody = (await response.json().catch(() => null)) as {
            code?: string;
            error?: string;
            message?: string;
            expiresAt?: string | null;
          } | null;
          setMissingInfo(errBody);
          setStatus("missing");
          return;
        }
        if (!response.ok) throw new Error("Gagal memeriksa sekolah.");
        const data: unknown = await response.json();
        const root = typeof data === "object" && data !== null && !Array.isArray(data) ? (data as Record<string, unknown>) : null;
        const nested =
          root && typeof root.data === "object" && root.data !== null && !Array.isArray(root.data)
            ? (root.data as Record<string, unknown>)
            : root && typeof root.school === "object" && root.school !== null && !Array.isArray(root.school)
              ? (root.school as Record<string, unknown>)
              : root;
        const isSchoolContext =
          nested !== null &&
          nested.kind !== "main" &&
          (nested.kind === "school" || (typeof nested.id === "string" && typeof nested.slug === "string"));
        if (!isSchoolContext) {
          throw new Error("Respons sekolah tidak valid.");
        }
        setContextWarning("");
        setMissingInfo(null);
        setStatus("ready");
      })
      .catch((failure: unknown) => {
        if (!isCallerAborted(failure, controller.signal)) {
          setContextWarning(describeFetchError(failure, "Koneksi ke server sekolah sedang lambat."));
        }
      });

    const handleTenantBlocked = (event: Event) => {
      const detail = (event as CustomEvent<TenantBlockedDetail>).detail;
      if (!detail) return;
      setMissingInfo({
        code: detail.code,
        error: detail.error,
        message: detail.message,
        expiresAt: detail.expiresAt,
      });
      setStatus("missing");
    };

    window.addEventListener(TENANT_BLOCKED_EVENT, handleTenantBlocked);
    return () => {
      controller.abort();
      window.removeEventListener(TENANT_BLOCKED_EVENT, handleTenantBlocked);
    };
  }, [schoolDomain]);

  if (status === "missing") {
    const isExpired = missingInfo?.code === "TENANT_EXPIRED" || missingInfo?.error === "TRIAL_EXPIRED";
    const isBlocked = isTenantBlockedPayload(missingInfo);
    return (
      <main className="glass-shell flex min-h-screen items-center justify-center p-6">
        <div className="glass-panel max-w-md rounded-3xl p-7">
          <h1 className="text-2xl font-bold text-slate-900">
            {isExpired
              ? "Masa Uji Coba Berakhir"
              : isBlocked
                ? "Akses Lembaga Dinonaktifkan"
                : "Sekolah / Lembaga Tidak Terdaftar (404)"}
          </h1>
          <p className="mt-4 text-sm leading-6 text-slate-700">
            {isExpired
              ? `Akses portal sekolah (${subdomainSlug}.${matchedBase ?? "pkbm.siput.id"}) otomatis diblokir karena masa uji coba / masa aktif telah berakhir${
                  missingInfo?.expiresAt ? ` pada ${formatEndDateId(missingInfo.expiresAt, true)}` : ""
                }. Hubungi admin untuk mengaktifkan atau memperpanjang paket langganan.`
              : readApiErrorMessage(missingInfo, "Sekolah tidak ditemukan atau tidak aktif.")}
          </p>
          <a className="master-primary mt-5 inline-block rounded-xl px-5 py-2.5 text-sm font-bold" href={`https://${matchedBase ?? "pkbm.siput.id"}`}>
            Kembali ke domain utama
          </a>
        </div>
      </main>
    );
  }
  if (mainDomain) {
    return (
      <Suspense fallback={<PortalSpinner label="Memuat halaman" />}>
        <Routes><Route path="/" element={<LandingPage />} /><Route path="/daftar" element={<SchoolRegistration />} /><Route path="/buku-tamu/:slug" element={<PublicGuestbookPage />} /><Route path="/login" element={<Unavailable schoolLogin />} /><Route path="/lms/login" element={<Unavailable schoolLogin />} /><Route path="/dinas/login" element={<DinasLogin />} /><Route path="/dinas" element={<DinasHome />} /><Route path="/dinas/berita-acara" element={<DinasHome />} /><Route path="/dinas/arsip-berita-acara" element={<DinasHome />} /><Route path="/master/login" element={<MasterLogin />} /><Route path="/master" element={<MasterHome />} /><Route path="*" element={<Unavailable />} /></Routes>
      </Suspense>
    );
  }
  if (schoolDomain) {
    return (
      <>
        {contextWarning && (
          <div role="status" className="fixed inset-x-0 top-0 z-50 flex items-center justify-center gap-3 bg-amber-950/90 px-4 py-2 text-xs font-medium text-amber-100 backdrop-blur">
            <span>{contextWarning}</span>
            <button type="button" onClick={() => setContextWarning("")} className="underline">Tutup</button>
          </div>
        )}
        <Suspense fallback={<PortalSpinner label="Memuat portal sekolah" />}>
          <Routes>
            <Route path="/" element={<PublicSchoolPortal />} />
            <Route path="/login" element={<SchoolLogin />} />
            <Route path="/sekolah" element={<SchoolHome />} />
            <Route path="/lms/login" element={<LmsLogin />} />
            <Route path="/lms" element={<LmsHome />} />
            <Route path="/ppdb/:slug" element={<PublicPPDB />} />
            <Route path="/buku-tamu/:slug" element={<PublicGuestbookPage />} />
            <Route path="/dinas/login" element={<DinasLogin />} />
            <Route path="/dinas" element={<DinasHome />} />
            <Route path="/dinas/berita-acara" element={<DinasHome />} />
            <Route path="/dinas/arsip-berita-acara" element={<DinasHome />} />
            <Route path="*" element={<Unavailable />} />
          </Routes>
        </Suspense>
      </>
    );
  }
  return <AppRoutes />;
}
