import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, Lock, Maximize2, Minimize2, RefreshCw, ShieldAlert, ShieldCheck } from "lucide-react";
import { fetchWithTimeout } from "./fetchWithTimeout";

export type ExamAntiCheatState = {
  batasToleransiKeluarTab: number;
  tabViolations: number;
  sisaToleransi?: number;
  terkunci: boolean;
  status?: string;
};

type ViolationWarning = {
  count: number;
  max: number;
  reason: "PINDAH_TAB" | "KELUAR_FOKUS";
};

const VIOLATION_COOLDOWN_MS = 2500;
const BLUR_GRACE_MS = 1800;

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toUpperCase();
  return tag === "TEXTAREA" || tag === "INPUT" || target.isContentEditable;
}

export function useExamAntiCheat({
  examId,
  basePath,
  initialAntiCheat,
  disabled,
  sandboxRole,
}: {
  examId: string;
  basePath: string;
  initialAntiCheat?: ExamAntiCheatState | null;
  disabled: boolean;
  sandboxRole?: "SISWA";
}) {
  const initialMax = typeof initialAntiCheat?.batasToleransiKeluarTab === "number"
    ? Math.max(0, Math.min(20, initialAntiCheat.batasToleransiKeluarTab))
    : 3;
  const initialViolations = typeof initialAntiCheat?.tabViolations === "number"
    ? Math.max(0, initialAntiCheat.tabViolations)
    : 0;
  const initialLocked = Boolean(initialAntiCheat?.terkunci) || initialViolations > initialMax;

  const [maxTolerance, setMaxTolerance] = useState(initialMax);
  const [violations, setViolations] = useState(initialViolations);
  const [locked, setLocked] = useState(initialLocked);
  const [warningModal, setWarningModal] = useState<ViolationWarning | null>(null);
  const [copyNotice, setCopyNotice] = useState("");
  const [checkingUnlock, setCheckingUnlock] = useState(false);
  const [unlockNotice, setUnlockNotice] = useState("");
  const [isFullscreen, setIsFullscreen] = useState(false);

  const lockedRef = useRef(locked);
  lockedRef.current = locked;
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;
  const violationsRef = useRef(violations);
  violationsRef.current = violations;
  const maxToleranceRef = useRef(maxTolerance);
  maxToleranceRef.current = maxTolerance;

  const lastViolationAtRef = useRef(0);
  const awayRecordedRef = useRef(false);
  const blurTimerRef = useRef<number | null>(null);
  const copyNoticeTimerRef = useRef<number | null>(null);

  const showCopyNotice = useCallback((message: string) => {
    setCopyNotice(message);
    if (copyNoticeTimerRef.current !== null) {
      window.clearTimeout(copyNoticeTimerRef.current);
    }
    copyNoticeTimerRef.current = window.setTimeout(() => {
      setCopyNotice("");
      copyNoticeTimerRef.current = null;
    }, 3500);
  }, []);

  const reportViolation = useCallback((reason: "PINDAH_TAB" | "KELUAR_FOKUS") => {
    if (disabledRef.current || lockedRef.current) return;
    const now = Date.now();
    if (awayRecordedRef.current) return;
    if (now - lastViolationAtRef.current < VIOLATION_COOLDOWN_MS) return;

    awayRecordedRef.current = true;
    lastViolationAtRef.current = now;

    const optimisticCount = violationsRef.current + 1;
    const limit = maxToleranceRef.current;
    const optimisticLocked = optimisticCount > limit;

    violationsRef.current = optimisticCount;
    setViolations(optimisticCount);
    if (optimisticLocked) {
      lockedRef.current = true;
      setLocked(true);
      setWarningModal(null);
      setUnlockNotice("");
    } else {
      setWarningModal({ count: optimisticCount, max: limit, reason });
    }

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...(sandboxRole ? { "X-Dev-Sandbox-Role": sandboxRole } : {}),
    };

    void fetch(`${basePath}/${encodeURIComponent(examId)}/pelanggaran`, {
      method: "POST",
      keepalive: true,
      headers,
      body: JSON.stringify({ alasan: reason }),
    })
      .then(async (res) => {
        const body = (await res.json().catch(() => null)) as ExamAntiCheatState | null;
        if (!res.ok || !body) return;
        if (typeof body.batasToleransiKeluarTab === "number") {
          maxToleranceRef.current = body.batasToleransiKeluarTab;
          setMaxTolerance(body.batasToleransiKeluarTab);
        }
        if (typeof body.tabViolations === "number") {
          violationsRef.current = body.tabViolations;
          setViolations(body.tabViolations);
        }
        const serverLimit = typeof body.batasToleransiKeluarTab === "number" ? body.batasToleransiKeluarTab : maxToleranceRef.current;
        const serverCount = typeof body.tabViolations === "number" ? body.tabViolations : violationsRef.current;
        const serverLocked = Boolean(body.terkunci) || serverCount > serverLimit;
        if (serverLocked) {
          lockedRef.current = true;
          setLocked(true);
          setWarningModal(null);
        } else {
          setWarningModal({ count: serverCount, max: serverLimit, reason });
        }
      })
      .catch(() => {
        // Keep optimistic client lock/warning state when network is momentarily offline
      });
  }, [basePath, examId, sandboxRole]);

  const checkUnlockStatus = useCallback(async (silent = false) => {
    if (!silent) {
      setCheckingUnlock(true);
      setUnlockNotice("");
    }
    try {
      const headers = sandboxRole ? { "X-Dev-Sandbox-Role": sandboxRole } : undefined;
      const res = await fetchWithTimeout(
        `${basePath}/${encodeURIComponent(examId)}/status-sesi`,
        headers ? { headers } : undefined,
        12_000,
      );
      const body = (await res.json().catch(() => null)) as (ExamAntiCheatState & { selesai?: boolean; error?: string }) | null;
      if (!res.ok || !body) {
        if (!silent) setUnlockNotice(body?.error || "Status sesi belum dapat diperiksa. Coba beberapa saat lagi.");
        return;
      }
      if (typeof body.batasToleransiKeluarTab === "number") {
        maxToleranceRef.current = body.batasToleransiKeluarTab;
        setMaxTolerance(body.batasToleransiKeluarTab);
      }
      if (typeof body.tabViolations === "number") {
        violationsRef.current = body.tabViolations;
        setViolations(body.tabViolations);
      }
      if (body.selesai) {
        setUnlockNotice("Sesi ujian ini telah diselesaikan.");
        return;
      }
      if (!body.terkunci) {
        lockedRef.current = false;
        awayRecordedRef.current = false;
        setLocked(false);
        setWarningModal(null);
        setUnlockNotice("");
      } else if (!silent) {
        setUnlockNotice("Sesi masih terkunci. Minta pengawas/tutor membuka kunci di Monitoring Ujian Live, atau kumpulkan jawaban sekarang.");
      }
    } catch {
      if (!silent) setUnlockNotice("Koneksi belum stabil. Coba periksa status kembali.");
    } finally {
      if (!silent) setCheckingUnlock(false);
    }
  }, [basePath, examId, sandboxRole]);

  // Listen for tab switching & sustained window blur (with grace window for flexibility)
  useEffect(() => {
    if (disabled || locked) return;

    const clearBlurTimer = () => {
      if (blurTimerRef.current !== null) {
        window.clearTimeout(blurTimerRef.current);
        blurTimerRef.current = null;
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        clearBlurTimer();
        reportViolation("PINDAH_TAB");
      } else {
        awayRecordedRef.current = false;
      }
    };

    const handleWindowBlur = () => {
      if (disabledRef.current || lockedRef.current) return;
      if (document.visibilityState === "hidden") return;
      clearBlurTimer();
      blurTimerRef.current = window.setTimeout(() => {
        blurTimerRef.current = null;
        if (!disabledRef.current && !lockedRef.current && !document.hasFocus()) {
          reportViolation("KELUAR_FOKUS");
        }
      }, BLUR_GRACE_MS);
    };

    const handleWindowFocus = () => {
      clearBlurTimer();
      awayRecordedRef.current = false;
    };

    const handleContextMenu = (event: MouseEvent) => {
      if (isEditableElement(event.target)) return;
      event.preventDefault();
      showCopyNotice("Klik kanan pada soal dinonaktifkan selama ujian berlangsung.");
    };

    const handleCopyOrCut = (event: ClipboardEvent) => {
      if (isEditableElement(event.target)) return;
      event.preventDefault();
      showCopyNotice("Menyalin teks soal dinonaktifkan selama ujian berlangsung.");
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      const ctrlOrMeta = event.ctrlKey || event.metaKey;
      if (event.key === "F12" || (ctrlOrMeta && event.shiftKey && (key === "i" || key === "j" || key === "c")) || (ctrlOrMeta && key === "u")) {
        event.preventDefault();
        showCopyNotice("Pintasan inspeksi dinonaktifkan selama ujian berlangsung.");
        return;
      }
      if (!isEditableElement(event.target) && ctrlOrMeta && (key === "c" || key === "x")) {
        event.preventDefault();
        showCopyNotice("Menyalin teks soal dinonaktifkan selama ujian berlangsung.");
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("blur", handleWindowBlur);
    window.addEventListener("focus", handleWindowFocus);
    document.addEventListener("contextmenu", handleContextMenu);
    document.addEventListener("copy", handleCopyOrCut);
    document.addEventListener("cut", handleCopyOrCut);
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      clearBlurTimer();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("blur", handleWindowBlur);
      window.removeEventListener("focus", handleWindowFocus);
      document.removeEventListener("contextmenu", handleContextMenu);
      document.removeEventListener("copy", handleCopyOrCut);
      document.removeEventListener("cut", handleCopyOrCut);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [disabled, locked, reportViolation, showCopyNotice]);

  // Auto-poll unlock status while locked so proctor unlock resumes smoothly
  useEffect(() => {
    if (!locked || disabled) return;
    const interval = window.setInterval(() => {
      void checkUnlockStatus(true);
    }, 10_000);
    return () => window.clearInterval(interval);
  }, [checkUnlockStatus, disabled, locked]);

  // Track optional fullscreen state
  useEffect(() => {
    const syncFullscreen = () => setIsFullscreen(Boolean(document.fullscreenElement));
    syncFullscreen();
    document.addEventListener("fullscreenchange", syncFullscreen);
    return () => document.removeEventListener("fullscreenchange", syncFullscreen);
  }, []);

  useEffect(() => {
    return () => {
      if (copyNoticeTimerRef.current !== null) window.clearTimeout(copyNoticeTimerRef.current);
      if (blurTimerRef.current !== null) window.clearTimeout(blurTimerRef.current);
    };
  }, []);

  const canFullscreen = typeof document !== "undefined" && typeof document.documentElement?.requestFullscreen === "function";

  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (document.documentElement?.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Fullscreen is optional and browser-dependent; ignore if blocked
    }
  }, []);

  return {
    maxTolerance,
    violations,
    remainingTolerance: Math.max(0, maxTolerance - violations),
    locked,
    warningModal,
    dismissWarning: () => setWarningModal(null),
    copyNotice,
    checkingUnlock,
    unlockNotice,
    checkUnlockStatus: () => void checkUnlockStatus(false),
    canFullscreen,
    isFullscreen,
    toggleFullscreen: () => void toggleFullscreen(),
  };
}

export function ExamAntiCheatBar({
  violations,
  maxTolerance,
  locked,
  canFullscreen,
  isFullscreen,
  onToggleFullscreen,
  copyNotice,
}: {
  violations: number;
  maxTolerance: number;
  locked: boolean;
  canFullscreen: boolean;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  copyNotice: string;
}) {
  const nearLimit = !locked && violations > 0 && violations >= maxTolerance;
  const hasWarning = !locked && violations > 0 && violations < maxTolerance;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-white/85 px-3.5 py-2 text-xs shadow-2xs backdrop-blur-md">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1 font-extrabold tabular-nums ${
              locked || nearLimit
                ? "bg-rose-100 text-rose-800"
                : hasWarning
                  ? "bg-amber-100 text-amber-900"
                  : "bg-emerald-50 text-emerald-800"
            }`}
          >
            {locked || nearLimit ? (
              <ShieldAlert size={14} aria-hidden="true" />
            ) : (
              <ShieldCheck size={14} aria-hidden="true" />
            )}
            {locked
              ? `Sesi Terkunci (${violations}/${maxTolerance})`
              : maxTolerance === 0
                ? "Mode Ketat: 0 Toleransi Pindah Tab"
                : `Pindah Tab: ${violations}/${maxTolerance}`}
          </span>
          <span className="text-[11px] text-slate-600">
            {locked
              ? "Batas pindah tab terlampaui."
              : maxTolerance === 0
                ? "Jangan meninggalkan halaman ujian."
                : violations === 0
                  ? "Tetap berada di halaman ujian selama mengerjakan."
                  : violations >= maxTolerance
                    ? "Peringatan terakhir! Pindah tab 1x lagi akan mengunci ujian."
                    : `Sisa toleransi ${Math.max(0, maxTolerance - violations)}x lagi.`}
          </span>
        </div>

        {canFullscreen && !locked && (
          <button
            type="button"
            onClick={onToggleFullscreen}
            className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
          >
            {isFullscreen ? <Minimize2 size={12} aria-hidden="true" /> : <Maximize2 size={12} aria-hidden="true" />}
            {isFullscreen ? "Keluar Layar Penuh" : "Layar Penuh"}
          </button>
        )}
      </div>

      {copyNotice && (
        <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
          {copyNotice}
        </p>
      )}
    </div>
  );
}

export function ExamAntiCheatWarningModal({
  warning,
  onDismiss,
}: {
  warning: ViolationWarning | null;
  onDismiss: () => void;
}) {
  if (!warning) return null;
  const remaining = Math.max(0, warning.max - warning.count);
  const isFinalWarning = remaining === 0;

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="anti-cheat-warning-title"
        className="w-full max-w-md rounded-3xl border border-amber-200 bg-white p-6 text-slate-900 shadow-2xl"
      >
        <div className="flex items-start gap-3">
          <span
            className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
              isFinalWarning ? "bg-rose-100 text-rose-700" : "bg-amber-100 text-amber-700"
            }`}
          >
            <AlertTriangle size={22} aria-hidden="true" />
          </span>
          <div>
            <h3 id="anti-cheat-warning-title" className="text-base font-extrabold text-slate-900">
              {isFinalWarning
                ? `Peringatan Terakhir (${warning.count}/${warning.max})`
                : `Peringatan Pindah Tab (${warning.count}/${warning.max})`}
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              {warning.reason === "PINDAH_TAB"
                ? "Sistem mendeteksi Anda meninggalkan tab atau aplikasi ujian."
                : "Sistem mendeteksi layar ujian kehilangan fokus terlalu lama."}
            </p>
          </div>
        </div>

        <div
          className={`mt-4 rounded-2xl border p-3.5 text-xs font-semibold leading-relaxed ${
            isFinalWarning
              ? "border-rose-200 bg-rose-50 text-rose-900"
              : "border-amber-200 bg-amber-50 text-amber-950"
          }`}
        >
          {isFinalWarning
            ? "Batas toleransi pindah tab telah tercapai. Jika Anda pindah tab atau meninggalkan layar ujian 1 kali lagi, sesi ujian akan langsung dikunci."
            : `Toleransi keluar tab sekolah Anda adalah ${warning.max} kali. Sisa toleransi Anda: ${remaining} kali lagi sebelum sesi dikunci.`}
        </div>

        <button
          type="button"
          autoFocus
          onClick={onDismiss}
          className="master-primary mt-5 w-full py-2.5 text-xs"
        >
          Saya Mengerti &amp; Lanjutkan Ujian
        </button>
      </div>
    </div>
  );
}

export function ExamAntiCheatLockScreen({
  examTitle,
  violations,
  maxTolerance,
  answeredCount,
  totalQuestions,
  busy,
  checkingUnlock,
  unlockNotice,
  onCheckUnlock,
  onSubmitNow,
}: {
  examTitle: string;
  violations: number;
  maxTolerance: number;
  answeredCount: number;
  totalQuestions: number;
  busy: boolean;
  checkingUnlock: boolean;
  unlockNotice: string;
  onCheckUnlock: () => void;
  onSubmitNow: () => void;
}) {
  return (
    <div className="dashboard-glass rounded-3xl border border-rose-200 bg-white/95 p-6 text-center shadow-xl sm:p-8">
      <span className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-100 text-rose-700">
        <Lock size={28} aria-hidden="true" />
      </span>
      <p className="mt-3 text-[11px] font-extrabold uppercase tracking-wider text-rose-600">
        KEAMANAN UJIAN CBT · SESI TERKUNCI
      </p>
      <h3 className="mt-1 text-lg font-extrabold text-slate-900">{examTitle}</h3>
      <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-slate-600">
        Akses soal dikunci sementara karena aktivitas pindah tab/layar ({violations}x) telah melebihi batas toleransi yang ditetapkan sekolah ({maxTolerance}x).
      </p>

      <div className="mx-auto mt-4 max-w-md rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-left text-xs text-slate-700">
        <p className="font-bold text-slate-900">Draf jawaban Anda tetap aman ({answeredCount}/{totalQuestions} soal terjawab).</p>
        <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[11px] leading-relaxed">
          <li>Jika terkunci karena kendala perangkat atau gangguan tak disengaja, hubungi pengawas/tutor untuk menekan tombol <strong>Buka Kunci</strong> pada Monitoring Ujian Live, lalu klik <strong>Periksa Status</strong>.</li>
          <li>Atau klik <strong>Kumpulkan Jawaban Sekarang</strong> bila Anda ingin mengakhiri ujian dan mengirimkan jawaban yang sudah terisi.</li>
        </ul>
      </div>

      {unlockNotice && (
        <p role="status" className="mx-auto mt-3 max-w-md rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-900">
          {unlockNotice}
        </p>
      )}

      <div className="mt-5 flex flex-col justify-center gap-2.5 sm:flex-row">
        <button
          type="button"
          disabled={checkingUnlock || busy}
          onClick={onCheckUnlock}
          className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-indigo-300 bg-indigo-50 px-4 py-2.5 text-xs font-bold text-indigo-800 hover:bg-indigo-100 disabled:opacity-50"
        >
          <RefreshCw size={14} className={checkingUnlock ? "animate-spin" : ""} aria-hidden="true" />
          {checkingUnlock ? "Memeriksa Status..." : "Periksa Status Buka Kunci"}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onSubmitNow}
          className="master-primary px-5 py-2.5 text-xs disabled:opacity-50"
        >
          {busy ? "Mengumpulkan..." : "Kumpulkan Jawaban Sekarang"}
        </button>
      </div>
    </div>
  );
}
