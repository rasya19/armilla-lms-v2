import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, Lock, Maximize2, Minimize2, ShieldAlert, ShieldCheck } from "lucide-react";

export type ExamAntiCheatState = {
  batasToleransiKeluarTab: number;
  tabViolations: number;
  sisaToleransi?: number;
  modeFokusWajib?: boolean;
  terkunci: boolean;
  status?: string;
};

type ViolationWarning = {
  count: number;
  max: number;
  reason: "PINDAH_TAB" | "KELUAR_FOKUS" | "KELUAR_LAYAR_PENUH";
};

type NavigatorWithKeyboardLock = Navigator & {
  keyboard?: {
    lock?: (keyCodes?: string[]) => Promise<void>;
    unlock?: () => void;
  };
};

const VIOLATION_COOLDOWN_MS = 2500;
const BLUR_GRACE_MS = 1800;

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toUpperCase();
  return tag === "TEXTAREA" || tag === "INPUT" || target.isContentEditable;
}

async function lockBrowserKeyboard() {
  try {
    const nav = navigator as NavigatorWithKeyboardLock;
    if (nav.keyboard?.lock) {
      await nav.keyboard.lock(["Escape", "AltLeft", "AltRight", "Tab"]);
    }
  } catch {
    // Keyboard Lock API is optional (supported in Chromium fullscreen)
  }
}

function unlockBrowserKeyboard() {
  try {
    const nav = navigator as NavigatorWithKeyboardLock;
    nav.keyboard?.unlock?.();
  } catch {
    // Ignore
  }
}

export async function releaseExamFullscreen() {
  unlockBrowserKeyboard();
  try {
    if (typeof document !== "undefined" && document.fullscreenElement && document.exitFullscreen) {
      await document.exitFullscreen();
    }
  } catch {
    // Ignore
  }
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
  const initialFocusLock =
    initialMax === 0 ||
    Boolean(initialAntiCheat?.modeFokusWajib) ||
    Boolean(initialAntiCheat?.terkunci) ||
    initialViolations > initialMax;

  const canFullscreen =
    typeof document !== "undefined" && typeof document.documentElement?.requestFullscreen === "function";

  const [maxTolerance, setMaxTolerance] = useState(initialMax);
  const [violations, setViolations] = useState(initialViolations);
  const [focusLockActive, setFocusLockActive] = useState(initialFocusLock);
  const [isFullscreen, setIsFullscreen] = useState(() =>
    typeof document !== "undefined" ? Boolean(document.fullscreenElement) : false,
  );
  const [mustReenterFocus, setMustReenterFocus] = useState(() =>
    initialFocusLock && (!canFullscreen ? initialViolations > initialMax : !(typeof document !== "undefined" && Boolean(document.fullscreenElement))),
  );
  const [warningModal, setWarningModal] = useState<ViolationWarning | null>(null);
  const [copyNotice, setCopyNotice] = useState("");
  const [fullscreenError, setFullscreenError] = useState("");
  const [resumeCooldownSec, setResumeCooldownSec] = useState(0);

  const focusLockRef = useRef(focusLockActive);
  focusLockRef.current = focusLockActive;
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;
  const violationsRef = useRef(violations);
  violationsRef.current = violations;
  const maxToleranceRef = useRef(maxTolerance);
  maxToleranceRef.current = maxTolerance;
  const wasFullscreenRef = useRef(isFullscreen);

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

  const triggerResumeCooldown = useCallback(() => {
    if (!canFullscreen) {
      setResumeCooldownSec(3);
    }
  }, [canFullscreen]);

  const reportViolation = useCallback(
    (reason: "PINDAH_TAB" | "KELUAR_FOKUS" | "KELUAR_LAYAR_PENUH") => {
      if (disabledRef.current) return;
      const now = Date.now();
      if (reason !== "KELUAR_LAYAR_PENUH" && awayRecordedRef.current) return;
      if (now - lastViolationAtRef.current < VIOLATION_COOLDOWN_MS) return;

      if (reason !== "KELUAR_LAYAR_PENUH") {
        awayRecordedRef.current = true;
      }
      lastViolationAtRef.current = now;

      const optimisticCount = Math.min(99, violationsRef.current + 1);
      const limit = maxToleranceRef.current;
      const shouldEngageFocusLock = focusLockRef.current || limit === 0 || optimisticCount > limit;

      violationsRef.current = optimisticCount;
      setViolations(optimisticCount);

      if (shouldEngageFocusLock) {
        focusLockRef.current = true;
        setFocusLockActive(true);
        setMustReenterFocus(true);
        setWarningModal(null);
        triggerResumeCooldown();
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
          const serverFocusLock =
            Boolean(body.modeFokusWajib) || Boolean(body.terkunci) || serverLimit === 0 || serverCount > serverLimit;
          if (serverFocusLock) {
            focusLockRef.current = true;
            setFocusLockActive(true);
            setMustReenterFocus(true);
            setWarningModal(null);
          } else {
            setWarningModal({ count: serverCount, max: serverLimit, reason });
          }
        })
        .catch(() => {
          // Keep optimistic focus-lock/warning state when network is momentarily offline
        });
    },
    [basePath, examId, sandboxRole, triggerResumeCooldown],
  );

  // Cooldown ticker for browsers without Fullscreen API (e.g., iOS Safari)
  useEffect(() => {
    if (resumeCooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setResumeCooldownSec((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resumeCooldownSec]);

  // Listen for tab switching, sustained blur, fullscreen exit, copy/shortcuts, and beforeunload
  useEffect(() => {
    if (disabled) return;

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
      if (disabledRef.current) return;
      if (document.visibilityState === "hidden") return;
      clearBlurTimer();
      blurTimerRef.current = window.setTimeout(() => {
        blurTimerRef.current = null;
        if (!disabledRef.current && !document.hasFocus()) {
          reportViolation("KELUAR_FOKUS");
        }
      }, BLUR_GRACE_MS);
    };

    const handleWindowFocus = () => {
      clearBlurTimer();
      awayRecordedRef.current = false;
    };

    const handleFullscreenChange = () => {
      const nowFull = Boolean(document.fullscreenElement);
      const wasFull = wasFullscreenRef.current;
      wasFullscreenRef.current = nowFull;
      setIsFullscreen(nowFull);
      if (nowFull) {
        setFullscreenError("");
        setMustReenterFocus(false);
        void lockBrowserKeyboard();
      } else {
        unlockBrowserKeyboard();
        if (wasFull && focusLockRef.current && !disabledRef.current) {
          setMustReenterFocus(true);
          reportViolation("KELUAR_LAYAR_PENUH");
        }
      }
    };

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!focusLockRef.current || disabledRef.current) return;
      event.preventDefault();
      event.returnValue = "Ujian sedang berlangsung dalam Mode Kunci Fokus. Selesaikan dan kumpulkan ujian terlebih dahulu.";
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
      if (
        event.key === "F12" ||
        (ctrlOrMeta && event.shiftKey && (key === "i" || key === "j" || key === "c")) ||
        (ctrlOrMeta && key === "u")
      ) {
        event.preventDefault();
        showCopyNotice("Pintasan inspeksi dinonaktifkan selama ujian berlangsung.");
        return;
      }
      if (
        focusLockRef.current &&
        (event.key === "F5" ||
          event.key === "F11" ||
          (ctrlOrMeta && (key === "t" || key === "w" || key === "n" || key === "l" || key === "r")) ||
          (event.altKey && (event.key === "ArrowLeft" || event.key === "ArrowRight")))
      ) {
        event.preventDefault();
        showCopyNotice("Mode Kunci Fokus aktif. Selesaikan dan kumpulkan ujian terlebih dahulu.");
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
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    window.addEventListener("beforeunload", handleBeforeUnload);
    document.addEventListener("contextmenu", handleContextMenu);
    document.addEventListener("copy", handleCopyOrCut);
    document.addEventListener("cut", handleCopyOrCut);
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      clearBlurTimer();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("blur", handleWindowBlur);
      window.removeEventListener("focus", handleWindowFocus);
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      window.removeEventListener("beforeunload", handleBeforeUnload);
      document.removeEventListener("contextmenu", handleContextMenu);
      document.removeEventListener("copy", handleCopyOrCut);
      document.removeEventListener("cut", handleCopyOrCut);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [disabled, reportViolation, showCopyNotice]);

  // Clean up timers & keyboard lock on unmount
  useEffect(() => {
    return () => {
      if (copyNoticeTimerRef.current !== null) window.clearTimeout(copyNoticeTimerRef.current);
      if (blurTimerRef.current !== null) window.clearTimeout(blurTimerRef.current);
      unlockBrowserKeyboard();
    };
  }, []);

  const enterFocusAndResume = useCallback(async () => {
    setFullscreenError("");
    if (canFullscreen && !document.fullscreenElement) {
      try {
        await document.documentElement.requestFullscreen();
        wasFullscreenRef.current = true;
        setIsFullscreen(true);
        await lockBrowserKeyboard();
        setMustReenterFocus(false);
        awayRecordedRef.current = false;
        return;
      } catch {
        setFullscreenError("Browser memblokir layar penuh otomatis. Klik tombol sekali lagi atau izinkan layar penuh pada browser Anda.");
        return;
      }
    }
    if (document.fullscreenElement) {
      await lockBrowserKeyboard();
    }
    setMustReenterFocus(false);
    awayRecordedRef.current = false;
  }, [canFullscreen]);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) {
        if (focusLockRef.current) return;
        unlockBrowserKeyboard();
        await document.exitFullscreen();
      } else if (document.documentElement?.requestFullscreen) {
        await document.documentElement.requestFullscreen();
        await lockBrowserKeyboard();
      }
    } catch {
      // Ignore browser fullscreen refusal
    }
  }, []);

  const needsFocusGate = focusLockActive && (mustReenterFocus || (canFullscreen && !isFullscreen));

  return {
    maxTolerance,
    violations,
    remainingTolerance: Math.max(0, maxTolerance - violations),
    focusLockActive,
    needsFocusGate,
    warningModal,
    dismissWarning: () => setWarningModal(null),
    copyNotice,
    fullscreenError,
    resumeCooldownSec,
    canFullscreen,
    isFullscreen,
    enterFocusAndResume: () => void enterFocusAndResume(),
    toggleFullscreen: () => void toggleFullscreen(),
    releaseFocusLock: () => void releaseExamFullscreen(),
  };
}

export function ExamAntiCheatBar({
  violations,
  maxTolerance,
  focusLockActive,
  canFullscreen,
  isFullscreen,
  onToggleFullscreen,
  copyNotice,
}: {
  violations: number;
  maxTolerance: number;
  focusLockActive: boolean;
  canFullscreen: boolean;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  copyNotice: string;
}) {
  const nearLimit = !focusLockActive && violations > 0 && violations >= maxTolerance;
  const hasWarning = !focusLockActive && violations > 0 && violations < maxTolerance;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-white/85 px-3.5 py-2 text-xs shadow-2xs backdrop-blur-md">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1 font-extrabold tabular-nums ${
              focusLockActive || nearLimit
                ? "bg-rose-100 text-rose-800"
                : hasWarning
                  ? "bg-amber-100 text-amber-900"
                  : "bg-emerald-50 text-emerald-800"
            }`}
          >
            {focusLockActive ? (
              <Lock size={13} aria-hidden="true" />
            ) : nearLimit ? (
              <ShieldAlert size={14} aria-hidden="true" />
            ) : (
              <ShieldCheck size={14} aria-hidden="true" />
            )}
            {focusLockActive
              ? maxTolerance === 0
                ? `Mode Kunci Fokus (0 Toleransi · ${violations}x pelanggaran)`
                : `Mode Kunci Fokus Aktif (${violations}/${maxTolerance}x)`
              : `Pindah Tab: ${violations}/${maxTolerance}`}
          </span>
          <span className="text-[11px] text-slate-600">
            {focusLockActive
              ? "Layar dikunci pada halaman ujian. Selesaikan dan kumpulkan seluruh soal tanpa berpindah tab."
              : violations === 0
                ? "Tetap berada di halaman ujian selama mengerjakan."
                : violations >= maxTolerance
                  ? "Peringatan terakhir! Pindah tab 1x lagi akan mengaktifkan Mode Kunci Fokus Layar Penuh wajib."
                  : `Sisa toleransi ${Math.max(0, maxTolerance - violations)}x lagi.`}
          </span>
        </div>

        {canFullscreen && !focusLockActive && (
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
            ? "Batas toleransi pindah tab telah tercapai. Jika Anda pindah tab 1 kali lagi, layar akan otomatis dikunci ke Mode Layar Penuh Wajib hingga ujian selesai dikumpulkan."
            : `Toleransi keluar tab sekolah Anda adalah ${warning.max} kali. Sisa toleransi Anda: ${remaining} kali lagi sebelum Mode Kunci Fokus Layar Penuh diaktifkan.`}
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

export function ExamAntiCheatFocusGate({
  examTitle,
  violations,
  maxTolerance,
  answeredCount,
  totalQuestions,
  canFullscreen,
  fullscreenError,
  resumeCooldownSec,
  onEnterFocus,
}: {
  examTitle: string;
  violations: number;
  maxTolerance: number;
  answeredCount: number;
  totalQuestions: number;
  canFullscreen: boolean;
  fullscreenError: string;
  resumeCooldownSec: number;
  onEnterFocus: () => void;
}) {
  const isInitialStrictMode = maxTolerance === 0 && violations === 0;

  return (
    <div className="dashboard-glass rounded-3xl border border-indigo-200 bg-white/95 p-6 text-center shadow-xl sm:p-8">
      <span
        className={`mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl ${
          isInitialStrictMode ? "bg-indigo-100 text-indigo-700" : "bg-rose-100 text-rose-700"
        }`}
      >
        <Lock size={28} aria-hidden="true" />
      </span>
      <p
        className={`mt-3 text-[11px] font-extrabold uppercase tracking-wider ${
          isInitialStrictMode ? "text-indigo-600" : "text-rose-600"
        }`}
      >
        {isInitialStrictMode ? "MODE KUNCI FOKUS UJIAN · 0 TOLERANSI PINDAH TAB" : "MODE KUNCI FOKUS AKTIF · SELESAIKAN UJIAN"}
      </p>
      <h3 className="mt-1 text-lg font-extrabold text-slate-900">{examTitle}</h3>
      <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-slate-600">
        {isInitialStrictMode
          ? "Sekolah menerapkan mode fokus penuh (0 toleransi pindah tab). Aktifkan layar penuh untuk mulai mengerjakan dan menyelesaikan seluruh soal."
          : `Aktivitas pindah tab/keluar layar (${violations}x) telah melebihi toleransi (${maxTolerance}x). Anda wajib tetap berada di Mode Layar Penuh untuk melanjutkan dan menyelesaikan seluruh soal hingga selesai.`}
      </p>

      <div className="mx-auto mt-4 max-w-md rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-left text-xs text-slate-700">
        <p className="font-bold text-slate-900">
          Progres pengerjaan tersimpan: {answeredCount} dari {totalQuestions} soal terjawab.
        </p>
        <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[11px] leading-relaxed">
          <li>Mode Layar Penuh menyembunyikan bar tab dan mencegah perpindahan tab selama ujian berlangsung.</li>
          <li>Lanjutkan mengerjakan seluruh soal yang tersisa, lalu tekan <strong>Selesai &amp; Kumpulkan</strong> di soal terakhir bila sudah selesai.</li>
          <li>Setiap kali keluar dari layar penuh atau berpindah aplikasi akan tetap tercatat di Monitoring Pengawas.</li>
        </ul>
      </div>

      {fullscreenError && (
        <p role="alert" className="mx-auto mt-3 max-w-md rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-900">
          {fullscreenError}
        </p>
      )}

      <div className="mt-5 flex justify-center">
        <button
          type="button"
          autoFocus
          disabled={resumeCooldownSec > 0}
          onClick={onEnterFocus}
          className="master-primary inline-flex cursor-pointer items-center justify-center gap-2 px-6 py-3 text-xs disabled:opacity-60"
        >
          <Maximize2 size={15} aria-hidden="true" />
          {resumeCooldownSec > 0
            ? `Tunggu ${resumeCooldownSec} detik untuk melanjutkan...`
            : canFullscreen
              ? isInitialStrictMode
                ? "Kunci Layar Penuh & Mulai Mengerjakan"
                : "Kunci Layar Penuh & Lanjutkan Mengerjakan"
              : "Kembali Fokus & Lanjutkan Mengerjakan"}
        </button>
      </div>
    </div>
  );
}
