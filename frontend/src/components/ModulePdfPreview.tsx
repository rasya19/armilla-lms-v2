import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  AlertCircle,
  BookOpen,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Loader2,
  Maximize2,
  Minimize2,
} from "lucide-react";

export type ResolvedModuleLink = {
  kind: "gdrive" | "pdf" | "data-pdf" | "image" | "external";
  originalUrl: string;
  embedUrl: string | null;
};

type RemoteResourcePayload =
  | { kind: "pdf"; finalUrl: string; filename?: string; previewUrl: string }
  | { kind: "image"; finalUrl: string; dataUrl: string }
  | { kind: "markdown" | "text"; finalUrl: string; content: string }
  | {
      kind: "html";
      finalUrl: string;
      title?: string;
      sanitizedHtml?: string;
      textExcerpt?: string;
      pdfLinks?: Array<{ label: string; url: string }>;
      iframeAllowed?: boolean;
    }
  | { kind: "fallback"; finalUrl?: string; reason?: string };

const SAFE_DRIVE_ID_RE = /^[A-Za-z0-9_-]{10,120}$/;

/**
 * Validates module URLs (https/http or data:application/pdf) and converts Google Drive / Docs links,
 * image links, or direct .pdf links into embeddable in-modal preview URLs (proxied same-origin for direct PDFs
 * and external resources so X-Frame-Options / CSP headers do not block or leave a blank white box).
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

  if (/\.(png|jpe?g|webp|gif)$/i.test(path)) {
    return {
      kind: "image",
      originalUrl: parsed.href,
      embedUrl: parsed.href,
    };
  }

  // Direct PDF links -> route through same-origin authenticated PDF preview proxy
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

function sanitizeClientHtml(rawHtml: string): string {
  if (typeof DOMParser !== "undefined") {
    try {
      const doc = new DOMParser().parseFromString(rawHtml, "text/html");
      doc.querySelectorAll("script, style, noscript, iframe, object, embed, form, input, textarea, select, button, svg, canvas, meta, link, base").forEach((el) => el.remove());
      doc.querySelectorAll("*").forEach((el) => {
        for (const attr of Array.from(el.attributes)) {
          const name = attr.name.toLowerCase();
          const val = attr.value.trim().toLowerCase();
          if (name.startsWith("on") || name === "style") {
            el.removeAttribute(attr.name);
            continue;
          }
          if ((name === "href" || name === "src") && (val.startsWith("javascript:") || val.startsWith("vbscript:") || val.startsWith("data:"))) {
            el.setAttribute(attr.name, "#");
          }
        }
        if (el.tagName === "A") {
          el.setAttribute("target", "_blank");
          el.setAttribute("rel", "noopener noreferrer");
        }
      });
      return doc.body.innerHTML;
    } catch {
      // fall through to regex sanitizer
    }
  }

  return rawHtml
    .replace(/<script\b[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[\s\S]*?<\/style>/gi, "")
    .replace(/<(iframe|object|embed|form|input|svg)\b[\s\S]*?(?:<\/\1>|\/?>)/gi, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
}

function detectTextFormat(raw: string): "html" | "markdown" | "text" {
  const trimmed = raw.trim();
  if (/<(p|h[1-6]|ul|ol|li|div|section|article|table|blockquote|br|strong|em)\b[^>]*>/i.test(trimmed)) {
    return "html";
  }
  if (/^#{1,3}\s+/m.test(trimmed) || /^[-*]\s+/m.test(trimmed) || /^\d+\.\s+/m.test(trimmed) || /\*\*[^*]+\*\*/.test(trimmed)) {
    return "markdown";
  }
  return "text";
}

function renderInlineMarkdown(text: string): ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g);
  return tokens.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return <strong key={idx} className="font-bold text-slate-950">{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code key={idx} className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[0.9em] text-indigo-800">
          {part.slice(1, -1)}
        </code>
      );
    }
    const linkMatch = part.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
    if (linkMatch) {
      return (
        <a
          key={idx}
          href={linkMatch[2]}
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold text-indigo-700 underline hover:text-indigo-800"
        >
          {linkMatch[1]}
        </a>
      );
    }
    return <Fragment key={idx}>{part}</Fragment>;
  });
}

function ModuleRichTextReader({
  content,
  format = "auto",
}: {
  content: string;
  format?: "auto" | "html" | "markdown" | "text";
}) {
  const trimmed = content.trim();
  const effectiveFormat = useMemo(
    () => (format === "auto" ? detectTextFormat(trimmed) : format),
    [format, trimmed],
  );
  const safeHtml = useMemo(
    () => (effectiveFormat === "html" ? sanitizeClientHtml(trimmed) : ""),
    [effectiveFormat, trimmed],
  );

  if (!trimmed) return null;

  if (effectiveFormat === "html") {
    return (
      <div
        className="prose prose-sm max-w-none text-sm leading-relaxed text-slate-800 [&_a]:font-semibold [&_a]:text-indigo-700 [&_a]:underline [&_h1]:mt-4 [&_h1]:text-lg [&_h1]:font-extrabold [&_h2]:mt-4 [&_h2]:text-base [&_h2]:font-extrabold [&_h3]:mt-3 [&_h3]:text-sm [&_h3]:font-bold [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-2 [&_table]:my-3 [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-slate-300 [&_td]:px-2.5 [&_td]:py-1.5 [&_th]:border [&_th]:border-slate-300 [&_th]:bg-slate-100 [&_th]:px-2.5 [&_th]:py-1.5 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5"
        dangerouslySetInnerHTML={{ __html: safeHtml }}
      />
    );
  }

  if (effectiveFormat === "markdown") {
    const lines = trimmed.split(/\r?\n/);
    const blocks: ReactNode[] = [];
    let listItems: string[] = [];
    let orderedItems: string[] = [];

    const flushLists = (keyPrefix: string) => {
      if (listItems.length > 0) {
        blocks.push(
          <ul key={`${keyPrefix}-ul`} className="my-2 list-disc space-y-1 pl-5 text-sm leading-relaxed text-slate-800">
            {listItems.map((it, idx) => <li key={idx}>{renderInlineMarkdown(it)}</li>)}
          </ul>,
        );
        listItems = [];
      }
      if (orderedItems.length > 0) {
        blocks.push(
          <ol key={`${keyPrefix}-ol`} className="my-2 list-decimal space-y-1 pl-5 text-sm leading-relaxed text-slate-800">
            {orderedItems.map((it, idx) => <li key={idx}>{renderInlineMarkdown(it)}</li>)}
          </ol>,
        );
        orderedItems = [];
      }
    };

    lines.forEach((rawLine, index) => {
      const line = rawLine.trim();
      if (!line) {
        flushLists(`ln-${index}`);
        return;
      }
      if (line.startsWith("### ")) {
        flushLists(`ln-${index}`);
        blocks.push(<h4 key={index} className="mt-3 text-sm font-extrabold text-slate-900">{renderInlineMarkdown(line.slice(4))}</h4>);
        return;
      }
      if (line.startsWith("## ")) {
        flushLists(`ln-${index}`);
        blocks.push(<h3 key={index} className="mt-4 text-base font-extrabold text-slate-900">{renderInlineMarkdown(line.slice(3))}</h3>);
        return;
      }
      if (line.startsWith("# ")) {
        flushLists(`ln-${index}`);
        blocks.push(<h2 key={index} className="mt-4 text-lg font-black text-slate-950">{renderInlineMarkdown(line.slice(2))}</h2>);
        return;
      }
      if (/^[-*]\s+/.test(line)) {
        if (orderedItems.length > 0) flushLists(`ln-${index}`);
        listItems.push(line.replace(/^[-*]\s+/, ""));
        return;
      }
      if (/^\d+\.\s+/.test(line)) {
        if (listItems.length > 0) flushLists(`ln-${index}`);
        orderedItems.push(line.replace(/^\d+\.\s+/, ""));
        return;
      }
      flushLists(`ln-${index}`);
      blocks.push(<p key={index} className="my-2 text-sm leading-relaxed text-slate-800">{renderInlineMarkdown(line)}</p>);
    });
    flushLists("end");

    return <div className="space-y-1">{blocks}</div>;
  }

  return <div className="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-800">{trimmed}</div>;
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

function useExternalResourcePreview(url: string | null, enabled: boolean): {
  loading: boolean;
  resource: RemoteResourcePayload | null;
} {
  const [state, setState] = useState<{ key: string; resource: RemoteResourcePayload | null }>({
    key: "",
    resource: null,
  });

  const requestKey = enabled && url ? url : "";

  useEffect(() => {
    if (!requestKey) return;
    let active = true;
    const controller = new AbortController();

    async function inspectUrl() {
      try {
        const res = await fetch(`/api/module-bank/preview-resource?url=${encodeURIComponent(requestKey)}`, {
          credentials: "same-origin",
          signal: controller.signal,
        });
        const body = (await res.json().catch(() => null)) as RemoteResourcePayload | null;
        if (!active) return;
        if (!res.ok || !body) {
          setState({
            key: requestKey,
            resource: {
              kind: "fallback",
              finalUrl: requestKey,
              reason: "Konten tautan eksternal tidak dapat dimuat langsung di modal.",
            },
          });
          return;
        }
        setState({ key: requestKey, resource: body });
      } catch {
        if (!active || controller.signal.aborted) return;
        setState({
          key: requestKey,
          resource: {
            kind: "fallback",
            finalUrl: requestKey,
            reason: "Koneksi pratinjau terputus. Gunakan tombol Buka di Tab Baru / Unduh untuk membaca modul.",
          },
        });
      }
    }

    void inspectUrl();
    return () => {
      active = false;
      controller.abort();
    };
  }, [requestKey]);

  if (!requestKey) return { loading: false, resource: null };
  if (state.key !== requestKey) return { loading: true, resource: null };
  return { loading: false, resource: state.resource };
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
                : resolved.kind === "image"
                  ? "Lampiran Gambar Modul"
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
          ) : resolved.kind === "image" && inlinePreview.src ? (
            <div className="flex justify-center p-3">
              <img src={inlinePreview.src} alt={title} className="max-h-[460px] w-auto rounded-lg object-contain" />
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
  content,
  contentFormat = "auto",
  onClose,
}: {
  url?: string | null;
  title: string;
  subtitle?: string | null;
  content?: string | null;
  contentFormat?: "auto" | "html" | "markdown" | "text";
  onClose: () => void;
}) {
  const [overridePdfUrl, setOverridePdfUrl] = useState<string | null>(null);
  const effectiveUrl = overridePdfUrl || url || null;
  const resolved = resolveModulePreview(effectiveUrl);

  const externalInspection = useExternalResourcePreview(
    resolved?.kind === "external" ? resolved.originalUrl : null,
    Boolean(resolved?.kind === "external"),
  );

  // If external resource resolved to a direct PDF URL, promote it into inline PDF blob loader
  const promotedPdfLink: ResolvedModuleLink | null =
    externalInspection.resource?.kind === "pdf"
      ? {
          kind: "pdf",
          originalUrl: externalInspection.resource.finalUrl,
          embedUrl: externalInspection.resource.previewUrl,
        }
      : resolved;

  const inlinePreview = useInlinePreviewSrc(promotedPdfLink, true);
  const [gdriveLoading, setGdriveLoading] = useState(true);
  const [gdriveTimedOut, setGdriveTimedOut] = useState(false);

  useEffect(() => {
    setGdriveLoading(true);
    setGdriveTimedOut(false);
    if (promotedPdfLink?.kind !== "gdrive") return;
    const timer = window.setTimeout(() => {
      setGdriveTimedOut(true);
      setGdriveLoading(false);
    }, 9000);
    return () => window.clearTimeout(timer);
  }, [promotedPdfLink?.embedUrl, promotedPdfLink?.kind]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const cleanTextContent = (content ?? "").trim();
  const hasStoredTextContent = cleanTextContent.length > 0;
  const openInNewTabHref = resolved?.originalUrl || (typeof url === "string" && /^https?:\/\//i.test(url.trim()) ? url.trim() : null);

  const modal = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Pratinjau Modul: ${title}`}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/75 p-2 backdrop-blur-sm sm:p-5"
    >
      <div className="flex max-h-[94dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl sm:rounded-3xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-200 bg-slate-50 px-4 py-3 sm:px-5 sm:py-3.5">
          <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700 sm:h-10 sm:w-10">
              <BookOpen size={18} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-sm font-extrabold text-slate-900 sm:text-base">{title}</h2>
              {subtitle && <p className="truncate text-[11px] text-slate-600 sm:text-xs">{subtitle}</p>}
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-1.5 sm:gap-2">
            {overridePdfUrl && (
              <button
                type="button"
                onClick={() => setOverridePdfUrl(null)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 sm:py-2"
              >
                ← Kembali
              </button>
            )}
            {openInNewTabHref && (
              <a
                href={openInNewTabHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-700 sm:px-3.5 sm:py-2"
              >
                <ExternalLink size={14} aria-hidden="true" />
                <span>Buka di Tab Baru / Unduh</span>
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100 sm:px-3.5 sm:py-2"
            >
              Tutup
            </button>
          </div>
        </div>

        {/* Scrollable Reader Area */}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-slate-100 p-3 sm:p-4">
          {/* Stored module text / HTML / Markdown summary or content */}
          {hasStoredTextContent && (
            <section className="mx-auto max-w-4xl rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs sm:p-6">
              <div className="mb-2 flex items-center gap-2 border-b border-slate-100 pb-2 text-xs font-extrabold uppercase tracking-wider text-indigo-700">
                <FileText size={14} aria-hidden="true" />
                <span>Ringkasan &amp; Materi Modul</span>
              </div>
              <ModuleRichTextReader content={cleanTextContent} format={contentFormat} />
            </section>
          )}

          {/* Embedded URL / File / External Content Reader */}
          {effectiveUrl && !resolved && (
            <div className="mx-auto max-w-3xl rounded-2xl border border-rose-200 bg-rose-50 p-5 text-center text-sm font-semibold text-rose-700">
              Tautan modul tidak valid atau tidak aman untuk ditampilkan.
            </div>
          )}

          {promotedPdfLink && promotedPdfLink.embedUrl && (
            <div className="space-y-2">
              {promotedPdfLink.kind === "image" ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-5">
                  <img
                    src={promotedPdfLink.embedUrl}
                    alt={title}
                    className="max-h-[70dvh] w-auto max-w-full rounded-xl object-contain"
                  />
                </div>
              ) : promotedPdfLink.kind === "gdrive" ? (
                <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                  {gdriveLoading && (
                    <div className="flex h-[62dvh] min-h-[340px] w-full flex-col items-center justify-center gap-3 bg-white text-sm font-semibold text-slate-600">
                      <Loader2 size={28} className="animate-spin text-indigo-600" aria-hidden="true" />
                      <span>Memuat pratinjau Google Drive langsung di modal...</span>
                    </div>
                  )}
                  <iframe
                    src={promotedPdfLink.embedUrl}
                    title={`Pratinjau Modul: ${title}`}
                    referrerPolicy="no-referrer"
                    allow="fullscreen"
                    onLoad={() => setGdriveLoading(false)}
                    className={`h-[66dvh] min-h-[360px] w-full border-0 bg-white sm:h-[72vh] ${gdriveLoading ? "hidden" : "block"}`}
                  />
                  {gdriveTimedOut && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
                      <span>
                        Jika pratinjau Google Drive tidak muncul (dibatasi izin akses atau popup), klik <strong>Buka di Tab Baru / Unduh</strong>.
                      </span>
                      {openInNewTabHref && (
                        <a
                          href={openInNewTabHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-1.5 font-bold text-white hover:bg-amber-700"
                        >
                          <ExternalLink size={12} /> Buka Sekarang
                        </a>
                      )}
                    </div>
                  )}
                </div>
              ) : inlinePreview.loading ? (
                <div className="flex h-[62dvh] min-h-[340px] w-full flex-col items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white text-sm font-semibold text-slate-600 shadow-sm">
                  <Loader2 size={28} className="animate-spin text-indigo-600" aria-hidden="true" />
                  <span>Memuat dokumen PDF langsung di jendela ini...</span>
                </div>
              ) : inlinePreview.error ? (
                <div className="mx-auto flex max-w-2xl flex-col items-center justify-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center">
                  <AlertCircle size={28} className="text-amber-600" aria-hidden="true" />
                  <p className="text-sm font-bold text-amber-900">{inlinePreview.error}</p>
                  <p className="max-w-md text-xs leading-relaxed text-amber-800">
                    Anda tetap dapat membaca atau mengunduh berkas langsung melalui tombol{" "}
                    <strong>Buka di Tab Baru / Unduh</strong>.
                  </p>
                  {openInNewTabHref && (
                    <a
                      href={openInNewTabHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700"
                    >
                      <ExternalLink size={14} /> Buka di Tab Baru / Unduh
                    </a>
                  )}
                </div>
              ) : inlinePreview.src ? (
                <iframe
                  src={inlinePreview.src}
                  title={`PDF Viewer: ${title}`}
                  referrerPolicy="no-referrer"
                  allow="fullscreen"
                  className="h-[66dvh] min-h-[360px] w-full rounded-2xl border border-slate-200 bg-white shadow-sm sm:h-[72vh]"
                />
              ) : null}
            </div>
          )}

          {/* External Link Inspection (HTML / Markdown / Text / Image / Discovered PDF / Safe Fallback) */}
          {resolved?.kind === "external" && externalInspection.loading && (
            <div className="mx-auto flex max-w-4xl flex-col items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm font-semibold text-slate-600 shadow-sm">
              <Loader2 size={26} className="animate-spin text-indigo-600" aria-hidden="true" />
              <span>Memuat isi modul dari tautan sumber langsung ke dalam pratinjau...</span>
            </div>
          )}

          {resolved?.kind === "external" && !externalInspection.loading && externalInspection.resource && (
            <>
              {externalInspection.resource.kind === "image" && (
                <div className="mx-auto flex max-w-4xl flex-col items-center rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                  <img
                    src={externalInspection.resource.dataUrl}
                    alt={title}
                    className="max-h-[70dvh] w-auto max-w-full rounded-xl object-contain"
                  />
                </div>
              )}

              {(externalInspection.resource.kind === "markdown" || externalInspection.resource.kind === "text") && (
                <section className="mx-auto max-w-4xl rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
                  <ModuleRichTextReader
                    content={externalInspection.resource.content}
                    format={externalInspection.resource.kind}
                  />
                </section>
              )}

              {externalInspection.resource.kind === "html" && (
                <div className="mx-auto max-w-4xl space-y-3">
                  {Array.isArray(externalInspection.resource.pdfLinks) &&
                    externalInspection.resource.pdfLinks.length > 0 && (
                      <section className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4">
                        <p className="text-xs font-extrabold uppercase tracking-wider text-indigo-900">
                          Berkas PDF Modul Ditemukan ({externalInspection.resource.pdfLinks.length})
                        </p>
                        <div className="mt-2.5 flex flex-wrap gap-2">
                          {externalInspection.resource.pdfLinks.map((pdf) => (
                            <button
                              key={pdf.url}
                              type="button"
                              onClick={() => setOverridePdfUrl(pdf.url)}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-bold text-white shadow-2xs hover:bg-indigo-700"
                            >
                              <FileText size={13} aria-hidden="true" />
                              Baca: {pdf.label}
                            </button>
                          ))}
                        </div>
                      </section>
                    )}

                  {(externalInspection.resource.textExcerpt ?? "").length >= 80 &&
                  externalInspection.resource.sanitizedHtml ? (
                    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
                      {externalInspection.resource.title && (
                        <h3 className="mb-3 border-b border-slate-100 pb-2 text-sm font-extrabold text-slate-900">
                          {externalInspection.resource.title}
                        </h3>
                      )}
                      <ModuleRichTextReader content={externalInspection.resource.sanitizedHtml} format="html" />
                    </section>
                  ) : (
                    <section className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:p-8">
                      <BookOpen size={30} className="text-indigo-500" aria-hidden="true" />
                      <div className="max-w-lg space-y-1">
                        <p className="text-sm font-extrabold text-slate-900">
                          Portal Modul Eksternal Memerlukan Tampilan Langsung Browser
                        </p>
                        <p className="text-xs leading-relaxed text-slate-600">
                          Sumber modul ({(() => {
                            try {
                              return new URL(resolved.originalUrl).hostname;
                            } catch {
                              return "tautan eksternal";
                            }
                          })()}) membatasi penanaman halaman penuh di dalam modal agar tidak tampil kotak kosong. Silakan baca ringkasan materi di atas atau klik tombol di bawah ini.
                        </p>
                      </div>
                      <a
                        href={resolved.originalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-indigo-700 sm:text-sm"
                      >
                        <ExternalLink size={15} aria-hidden="true" />
                        Buka di Tab Baru / Unduh
                      </a>
                    </section>
                  )}
                </div>
              )}

              {externalInspection.resource.kind === "fallback" && (
                <section className="mx-auto flex max-w-3xl flex-col items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:p-8">
                  <AlertCircle size={30} className="text-amber-500" aria-hidden="true" />
                  <div className="max-w-md space-y-1">
                    <p className="text-sm font-extrabold text-slate-900">Tautan Eksternal Modul Belajar</p>
                    <p className="text-xs leading-relaxed text-slate-600">
                      {externalInspection.resource.reason ||
                        "Halaman sumber tidak mendukung penayangan langsung di dalam modal."}
                    </p>
                  </div>
                  <a
                    href={resolved.originalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-indigo-700 sm:text-sm"
                  >
                    <ExternalLink size={15} aria-hidden="true" />
                    Buka di Tab Baru / Unduh
                  </a>
                </section>
              )}
            </>
          )}

          {!effectiveUrl && !hasStoredTextContent && (
            <div className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
              Belum ada konten teks maupun tautan lampiran pada modul ini.
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modal, document.body) : modal;
}
