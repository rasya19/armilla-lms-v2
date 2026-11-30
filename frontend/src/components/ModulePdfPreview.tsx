import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ExternalLink, Eye, EyeOff, FileText, Loader2, Maximize2, Minimize2 } from "lucide-react";

export type ResolvedModuleLink = {
  kind: "gdrive" | "pdf" | "data-pdf" | "external";
  originalUrl: string;
  embedUrl: string | null;
};

const SAFE_DRIVE_ID_RE = /^[A-Za-z0-9_-]{10,120}$/;

/**
 * Validates module URLs (https/http or data:application/pdf) and converts Google Drive / Docs links
 * or direct .pdf links into embeddable in-modal preview URLs (proxied same-origin for direct PDFs
 * so external X-Frame-Options / CSP headers do not block the inline viewer).
 */
export function resolveModulePreview(rawUrl: string | null | undefined): ResolvedModuleLink | null {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  if (/^data:application\/pdf;base64,[A-Za-z0-9+/=\s]+$/i.test(trimmed)) {
    return {
      kind: "data-pdf",
      originalUrl: trimmed,
      embedUrl: trimmed,
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
  if (parsed.username || parsed.password) return null;

  const host = parsed.hostname.toLowerCase();
  const path = parsed.pathname;

  // Google Drive: /file/d/<ID>/view or /file/d/<ID>/edit or /file/d/<ID>/preview
  if (host === "drive.google.com") {
    const fileMatch = path.match(/^\/file\/d\/([^/]+)(?:\/(view|edit|preview))?/i);
    if (fileMatch && SAFE_DRIVE_ID_RE.test(fileMatch[1])) {
      return {
        kind: "gdrive",
        originalUrl: parsed.href,
        embedUrl: `https://drive.google.com/file/d/${fileMatch[1]}/preview`,
      };
    }
    const idParam = parsed.searchParams.get("id");
    if (idParam && SAFE_DRIVE_ID_RE.test(idParam)) {
      return {
        kind: "gdrive",
        originalUrl: parsed.href,
        embedUrl: `https://drive.google.com/file/d/${idParam}/preview`,
      };
    }
  }

  // Google Docs / Slides / Sheets: /<type>/d/<ID>/edit or /view -> /preview
  if (host === "docs.google.com") {
    const docMatch = path.match(/^\/(document|presentation|spreadsheets)\/d\/([^/]+)(?:\/(edit|view|preview))?/i);
    if (docMatch && SAFE_DRIVE_ID_RE.test(docMatch[2])) {
      return {
        kind: "gdrive",
        originalUrl: parsed.href,
        embedUrl: `https://docs.google.com/${docMatch[1].toLowerCase()}/d/${docMatch[2]}/preview`,
      };
    }
  }

  // Direct PDF links -> route through same-origin authenticated PDF preview proxy
  // so external hosts with X-Frame-Options / frame-ancestors never block the modal viewer
  if (path.toLowerCase().endsWith(".pdf") || parsed.search.toLowerCase().includes(".pdf")) {
    const isSameOrigin = typeof window !== "undefined" && parsed.origin === window.location.origin;
    return {
      kind: "pdf",
      originalUrl: parsed.href,
      embedUrl: isSameOrigin
        ? parsed.href
        : `/api/module-bank/preview-pdf?url=${encodeURIComponent(parsed.href)}`,
    };
  }

  return {
    kind: "external",
    originalUrl: parsed.href,
    embedUrl: null,
  };
}

function useInlinePreviewSrc(
  resolved: ResolvedModuleLink | null,
  enabled: boolean,
): { src: string | null; loading: boolean; error: string } {
  const [blobState, setBlobState] = useState<{ key: string; url: string | null; error: string }>({
    key: "",
    url: null,
    error: "",
  });

  const needsBlob = Boolean(enabled && resolved && (resolved.kind === "pdf" || resolved.kind === "data-pdf") && resolved.embedUrl);
  const requestKey = needsBlob && resolved?.embedUrl ? `${resolved.kind}:${resolved.embedUrl}` : "";

  useEffect(() => {
    if (!needsBlob || !resolved?.embedUrl) return;
    let active = true;
    let objectUrl: string | null = null;
    const controller = new AbortController();

    async function loadPdfBlob() {
      try {
        const res = await fetch(resolved!.embedUrl!, {
          credentials: "same-origin",
          signal: controller.signal,
        });
        if (!res.ok) {
          const body = (await res.json().catch(() => null)) as { error?: string } | null;
          throw new Error(body?.error || `Dokumen PDF gagal dimuat (HTTP ${res.status}).`);
        }
        const rawBlob = await res.blob();
        const pdfBlob =
          rawBlob.type === "application/pdf" ? rawBlob : new Blob([rawBlob], { type: "application/pdf" });
        objectUrl = URL.createObjectURL(pdfBlob);
        if (!active) {
          URL.revokeObjectURL(objectUrl);
          return;
        }
        setBlobState({ key: requestKey, url: objectUrl, error: "" });
      } catch (err) {
        if (!active || controller.signal.aborted) return;
        const message = err instanceof Error ? err.message : "Pratinjau PDF belum dapat dimuat.";
        setBlobState({ key: requestKey, url: null, error: message });
      }
    }

    void loadPdfBlob();

    return () => {
      active = false;
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [needsBlob, requestKey, resolved]);

  if (!enabled || !resolved || !resolved.embedUrl) {
    return { src: null, loading: false, error: "" };
  }
  if (!needsBlob) {
    return { src: resolved.embedUrl, loading: false, error: "" };
  }
  if (blobState.key !== requestKey) {
    return { src: null, loading: true, error: "" };
  }
  return { src: blobState.url, loading: false, error: blobState.error };
}

export function ModulePdfPreview({
  url,
  title,
  defaultExpanded = false,
  dark = false,
}: {
  url: string | null | undefined;
  title: string;
  defaultExpanded?: boolean;
  dark?: boolean;
}) {
  const resolved = resolveModulePreview(url);
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [tall, setTall] = useState(false);
  const inlinePreview = useInlinePreviewSrc(resolved, expanded);

  if (!url || !url.trim()) return null;

  if (!resolved) {
    return <p className="mt-2 text-xs font-medium text-rose-700">Tautan modul tidak valid atau tidak aman untuk ditampilkan.</p>;
  }

  const canEmbed = Boolean(resolved.embedUrl);

  return (
    <div
      className={`mt-3 rounded-xl border p-3 ${
        dark ? "border-white/15 bg-slate-950/60 text-slate-200" : "border-slate-200 bg-white/90 text-slate-800"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <FileText
            size={15}
            className={dark ? "shrink-0 text-sky-300" : "shrink-0 text-indigo-600"}
            aria-hidden="true"
          />
          <span className="truncate text-xs font-bold">
            {resolved.kind === "gdrive"
              ? "Dokumen Google Drive (Pratinjau PDF)"
              : resolved.kind === "pdf" || resolved.kind === "data-pdf"
                ? "Dokumen Modul PDF"
                : "Tautan Lampiran Modul"}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {canEmbed && (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition ${
                dark
                  ? "border-sky-400/30 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25"
                  : "border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100"
              }`}
            >
              {expanded ? <EyeOff size={13} aria-hidden="true" /> : <Eye size={13} aria-hidden="true" />}
              {expanded ? "Sembunyikan Pratinjau" : "Pratinjau PDF"}
            </button>
          )}

          {canEmbed && expanded && (
            <button
              type="button"
              onClick={() => setTall((prev) => !prev)}
              aria-label={tall ? "Perkecil tampilan PDF" : "Perbesar tampilan PDF"}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-xs font-semibold transition ${
                dark
                  ? "border-white/15 bg-white/5 text-slate-200 hover:bg-white/10"
                  : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              {tall ? <Minimize2 size={13} aria-hidden="true" /> : <Maximize2 size={13} aria-hidden="true" />}
            </button>
          )}

          <a
            href={resolved.originalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              dark
                ? "bg-emerald-600 text-white hover:bg-emerald-500"
                : "bg-slate-900 text-white hover:bg-slate-800"
            }`}
          >
            <ExternalLink size={13} aria-hidden="true" />
            Buka di Tab Baru / Unduh
          </a>
        </div>
      </div>

      {canEmbed && expanded && resolved.embedUrl && (
        <div
          className={`mt-3 overflow-hidden rounded-xl border ${
            dark ? "border-white/15 bg-slate-900" : "border-slate-200 bg-slate-100"
          }`}
        >
          {inlinePreview.loading ? (
            <div className="flex h-[320px] flex-col items-center justify-center gap-2 text-xs font-semibold text-slate-500">
              <Loader2 size={22} className="animate-spin text-indigo-500" aria-hidden="true" />
              <span>Memuat pratinjau dokumen PDF...</span>
            </div>
          ) : inlinePreview.error ? (
            <div className="p-6 text-center text-xs font-semibold text-rose-600">
              {inlinePreview.error}
            </div>
          ) : inlinePreview.src ? (
            <iframe
              src={inlinePreview.src}
              title={`Pratinjau PDF: ${title}`}
              loading="lazy"
              referrerPolicy="no-referrer"
              allow="fullscreen"
              className={`w-full border-0 transition-all ${tall ? "h-[72vh] min-h-[560px]" : "h-[460px] sm:h-[520px]"}`}
            />
          ) : null}
        </div>
      )}
    </div>
  );
}

export function ModulePdfViewerModal({
  url,
  title,
  subtitle,
  onClose,
}: {
  url: string | null | undefined;
  title: string;
  subtitle?: string | null;
  onClose: () => void;
}) {
  const resolved = resolveModulePreview(url);
  const inlinePreview = useInlinePreviewSrc(resolved, true);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const modal = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`PDF Viewer: ${title}`}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/75 p-3 backdrop-blur-sm sm:p-6"
    >
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3.5">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700">
              <FileText size={18} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-sm font-extrabold text-slate-900 sm:text-base">{title}</h2>
              {subtitle && <p className="truncate text-xs text-slate-600">{subtitle}</p>}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {resolved && (
              <a
                href={resolved.originalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-700"
              >
                <ExternalLink size={14} aria-hidden="true" />
                Buka di Tab Baru / Unduh
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100"
            >
              Tutup
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-auto bg-slate-100 p-3 sm:p-4">
          {!resolved ? (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center text-sm font-semibold text-rose-700">
              Tautan modul PDF tidak valid atau tidak aman untuk ditampilkan.
            </div>
          ) : resolved.embedUrl ? (
            <div className="space-y-2.5">
              {inlinePreview.loading ? (
                <div className="flex h-[72vh] min-h-[420px] w-full flex-col items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white text-sm font-semibold text-slate-600 shadow-sm">
                  <Loader2 size={28} className="animate-spin text-indigo-600" aria-hidden="true" />
                  <span>Memuat dokumen PDF langsung di halaman ini...</span>
                </div>
              ) : inlinePreview.error ? (
                <div className="flex h-[50vh] min-h-[300px] w-full flex-col items-center justify-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center">
                  <p className="text-sm font-bold text-amber-900">{inlinePreview.error}</p>
                  <p className="max-w-md text-xs text-amber-800">
                    Anda tetap dapat membuka atau mengunduh berkas langsung melalui tombol{" "}
                    <strong>Buka di Tab Baru / Unduh</strong> di kanan atas.
                  </p>
                </div>
              ) : inlinePreview.src ? (
                <iframe
                  src={inlinePreview.src}
                  title={`PDF Viewer: ${title}`}
                  referrerPolicy="no-referrer"
                  allow="fullscreen"
                  className="h-[72vh] min-h-[420px] w-full rounded-2xl border border-slate-200 bg-white shadow-sm"
                />
              ) : null}
              <p className="text-center text-xs text-slate-500">
                Pratinjau tampil langsung di jendela ini. Gunakan tombol{" "}
                <span className="font-bold text-slate-700">Buka di Tab Baru / Unduh</span> di kanan atas jika ingin mengunduh berkas.
              </p>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center gap-4 rounded-2xl border border-slate-200 bg-white p-10 text-center">
              <FileText size={36} className="text-indigo-500" aria-hidden="true" />
              <div className="max-w-md space-y-1">
                <p className="text-sm font-extrabold text-slate-900">Tautan Eksternal Modul Belajar</p>
                <p className="text-xs text-slate-600">
                  Sumber tautan ini tidak berbentuk PDF langsung atau Google Drive Preview. Buka di tab baru untuk membaca atau mengunduhnya.
                </p>
              </div>
              <a
                href={resolved.originalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-indigo-700"
              >
                <ExternalLink size={15} aria-hidden="true" />
                Buka di Tab Baru / Unduh
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modal, document.body) : modal;
}
