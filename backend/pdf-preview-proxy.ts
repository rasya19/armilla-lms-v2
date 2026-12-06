import { lookup } from "dns/promises";
import { isIP } from "net";
import type { Request, RequestHandler } from "express";

const MAX_PDF_PROXY_BYTES = 25 * 1024 * 1024; // 25 MB
const FETCH_TIMEOUT_MS = 15_000;
const MAX_REDIRECTS = 4;

function isPrivateOrBlockedIpv4(ip: string): boolean {
  const parts = ip.split(".").map((segment) => Number(segment));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true; // link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a >= 224) return true; // multicast / reserved
  return false;
}

function isPrivateOrBlockedIp(ip: string): boolean {
  const cleaned = ip.trim().toLowerCase();
  const version = isIP(cleaned);
  if (version === 4) return isPrivateOrBlockedIpv4(cleaned);
  if (version === 6) {
    if (cleaned === "::" || cleaned === "::1") return true;
    if (cleaned.startsWith("fe80:") || cleaned.startsWith("fc") || cleaned.startsWith("fd") || cleaned.startsWith("ff")) {
      return true;
    }
    if (cleaned.startsWith("::ffff:")) {
      const mapped = cleaned.slice("::ffff:".length);
      if (isIP(mapped) === 4) return isPrivateOrBlockedIpv4(mapped);
    }
    return false;
  }
  return true;
}

async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("Tautan PDF tidak valid.");
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("Hanya tautan HTTP/HTTPS yang didukung untuk pratinjau PDF.");
  }
  if (parsed.username || parsed.password) {
    throw new Error("Tautan PDF tidak boleh memuat kredensial.");
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    throw new Error("Host tujuan tidak diizinkan untuk pratinjau.");
  }

  if (isIP(host)) {
    if (isPrivateOrBlockedIp(host)) {
      throw new Error("Alamat IP tujuan tidak diizinkan untuk pratinjau.");
    }
    return parsed;
  }

  const records = await lookup(host, { all: true });
  if (!records || records.length === 0) {
    throw new Error("Host dokumen PDF tidak dapat dijangkau.");
  }
  for (const rec of records) {
    if (isPrivateOrBlockedIp(rec.address)) {
      throw new Error("Alamat tujuan dokumen tidak diizinkan.");
    }
  }

  return parsed;
}

function hasPdfMagicHeader(buf: Buffer): boolean {
  if (buf.length < 5) return false;
  // Allow minor leading whitespace/BOM before %PDF-
  const slice = buf.subarray(0, Math.min(buf.length, 32)).toString("latin1");
  return slice.includes("%PDF-");
}

async function fetchPdfFollowingSafeRedirects(initialUrl: string): Promise<{ buffer: Buffer; finalUrl: URL }> {
  let currentUrl = await assertSafePublicUrl(initialUrl);

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const response = await fetch(currentUrl.href, {
      method: "GET",
      redirect: "manual",
      headers: {
        Accept: "application/pdf,application/octet-stream;q=0.9,*/*;q=0.5",
        "User-Agent": "SIPUT-PKBM-PDF-Viewer/1.0",
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location || hop === MAX_REDIRECTS) {
        throw new Error("Pengalihan tautan dokumen PDF terlalu banyak atau tidak valid.");
      }
      const nextUrl = new URL(location, currentUrl).href;
      currentUrl = await assertSafePublicUrl(nextUrl);
      continue;
    }

    if (!response.ok) {
      throw new Error(`Dokumen PDF gagal dimuat dari sumber (HTTP ${response.status}).`);
    }

    const contentLengthHeader = response.headers.get("content-length");
    if (contentLengthHeader) {
      const declaredSize = Number(contentLengthHeader);
      if (Number.isFinite(declaredSize) && declaredSize > MAX_PDF_PROXY_BYTES) {
        throw new Error("Ukuran dokumen PDF melebihi batas pratinjau (25 MB).");
      }
    }

    const reader = response.body?.getReader();
    let buffer: Buffer;
    if (reader) {
      const chunks: Uint8Array[] = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;
        total += value.byteLength;
        if (total > MAX_PDF_PROXY_BYTES) {
          await reader.cancel().catch(() => undefined);
          throw new Error("Ukuran dokumen PDF melebihi batas pratinjau (25 MB).");
        }
        chunks.push(value);
      }
      buffer = Buffer.concat(chunks);
    } else {
      const arrBuf = await response.arrayBuffer();
      if (arrBuf.byteLength > MAX_PDF_PROXY_BYTES) {
        throw new Error("Ukuran dokumen PDF melebihi batas pratinjau (25 MB).");
      }
      buffer = Buffer.from(arrBuf);
    }

    const contentType = (response.headers.get("content-type") || "").toLowerCase();
    if (!contentType.includes("application/pdf") && !hasPdfMagicHeader(buffer)) {
      throw new Error("Tautan sumber tidak mengembalikan berkas PDF yang dapat dipratinjau.");
    }

    return { buffer, finalUrl: currentUrl };
  }

  throw new Error("Dokumen PDF belum dapat dimuat.");
}

export function pdfPreviewProxyHandler(
  isAuthenticated: (req: Request) => Promise<boolean>,
): RequestHandler {
  return async (req, res) => {
    try {
      const allowed = await isAuthenticated(req);
      if (!allowed) {
        return res.status(401).json({ error: "Sesi tidak valid. Silakan masuk terlebih dahulu." });
      }

      const rawUrl = typeof req.query.url === "string" ? req.query.url.trim() : "";
      if (!rawUrl) {
        return res.status(400).json({ error: "Parameter tautan PDF wajib diisi." });
      }

      const { buffer, finalUrl } = await fetchPdfFollowingSafeRedirects(rawUrl);
      const rawName = finalUrl.pathname.split("/").pop() || "modul-belajar.pdf";
      const safeFilename = rawName.replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 120) || "modul-belajar.pdf";

      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `inline; filename="${safeFilename}"`);
      res.setHeader("Content-Length", String(buffer.length));
      res.setHeader("Cache-Control", "private, max-age=300");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("X-Frame-Options", "SAMEORIGIN");
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'self' 'unsafe-inline' blob: data:; object-src 'self' blob: data:; frame-ancestors 'self'",
      );

      return res.status(200).send(buffer);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Pratinjau PDF belum dapat dimuat.";
      return res.status(422).json({ error: message });
    }
  };
}

const MAX_RESOURCE_TEXT_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

function stripHtmlTags(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractSanitizedHtmlPreview(
  rawHtml: string,
  baseUrl: URL,
): {
  title: string;
  sanitizedHtml: string;
  textExcerpt: string;
  pdfLinks: Array<{ label: string; url: string }>;
} {
  const titleMatch = rawHtml.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const pageTitle = titleMatch ? stripHtmlTags(titleMatch[1]).slice(0, 180) : "";

  const pdfLinks: Array<{ label: string; url: string }> = [];
  const seenPdfUrls = new Set<string>();
  const anchorRegex = /<a\b[^>]*\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = anchorRegex.exec(rawHtml)) !== null && pdfLinks.length < 15) {
    const rawHref = (m[1] || m[2] || m[3] || "").trim();
    if (!rawHref) continue;
    try {
      const resolved = new URL(rawHref, baseUrl);
      if (
        (resolved.protocol === "https:" || resolved.protocol === "http:") &&
        (resolved.pathname.toLowerCase().endsWith(".pdf") || resolved.search.toLowerCase().includes(".pdf")) &&
        !seenPdfUrls.has(resolved.href)
      ) {
        seenPdfUrls.add(resolved.href);
        const label = stripHtmlTags(m[4] || "") || resolved.pathname.split("/").pop() || "Dokumen PDF";
        pdfLinks.push({ label: label.slice(0, 140), url: resolved.href });
      }
    } catch {
      // ignore invalid link
    }
  }

  const mainMatch =
    rawHtml.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i) ||
    rawHtml.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i) ||
    rawHtml.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
  let cleaned = mainMatch ? mainMatch[1] : rawHtml;

  cleaned = cleaned
    .replace(/<script\b[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[\s\S]*?<\/style>/gi, "")
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, "")
    .replace(/<(iframe|object|embed|form|input|textarea|select|button|svg|canvas|meta|link|base)\b[\s\S]*?(?:<\/\1>|\/?>)/gi, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/\b(href|src)\s*=\s*(?:"\s*(?:javascript|vbscript|data):[^"]*"|'\s*(?:javascript|vbscript|data):[^']*')/gi, '$1="#"');

  const textExcerpt = stripHtmlTags(cleaned).slice(0, 12_000);
  const trimmedHtml = cleaned.trim().slice(0, 80_000);

  return {
    title: pageTitle,
    sanitizedHtml: trimmedHtml,
    textExcerpt,
    pdfLinks,
  };
}

function isFramingAllowed(headers: Headers): boolean {
  const xfo = (headers.get("x-frame-options") || "").trim().toUpperCase();
  if (xfo === "DENY" || xfo === "SAMEORIGIN" || xfo.startsWith("ALLOW-FROM")) {
    return false;
  }
  const csp = (headers.get("content-security-policy") || "").toLowerCase();
  if (csp.includes("frame-ancestors")) {
    const directive = csp.split(";").find((d) => d.trim().startsWith("frame-ancestors")) || "";
    if (!directive.includes("*")) {
      return false;
    }
  }
  return true;
}

export function moduleResourcePreviewHandler(
  isAuthenticated: (req: Request) => Promise<boolean>,
): RequestHandler {
  return async (req, res) => {
    try {
      const allowed = await isAuthenticated(req);
      if (!allowed) {
        return res.status(401).json({ error: "Sesi tidak valid. Silakan masuk terlebih dahulu." });
      }

      const rawUrl = typeof req.query.url === "string" ? req.query.url.trim() : "";
      if (!rawUrl) {
        return res.status(400).json({ error: "Parameter tautan modul wajib diisi." });
      }

      let currentUrl = await assertSafePublicUrl(rawUrl);
      let finalResponse: globalThis.Response | null = null;

      for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
        const response = await fetch(currentUrl.href, {
          method: "GET",
          redirect: "manual",
          headers: {
            Accept: "application/pdf,text/html,text/markdown,text/plain,image/*;q=0.9,*/*;q=0.5",
            "User-Agent": "SIPUT-PKBM-Module-Viewer/1.0",
          },
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });

        if (response.status >= 300 && response.status < 400) {
          const location = response.headers.get("location");
          if (!location || hop === MAX_REDIRECTS) {
            return res.json({
              kind: "fallback",
              finalUrl: currentUrl.href,
              reason: "Pengalihan tautan modul terlalu banyak atau tidak valid.",
            });
          }
          currentUrl = await assertSafePublicUrl(new URL(location, currentUrl).href);
          continue;
        }

        finalResponse = response;
        break;
      }

      if (!finalResponse || !finalResponse.ok) {
        const code = finalResponse?.status ?? 502;
        return res.json({
          kind: "fallback",
          finalUrl: currentUrl.href,
          reason: `Sumber modul mengembalikan HTTP ${code}. Gunakan tombol Buka di Tab Baru / Unduh untuk membuka langsung.`,
        });
      }

      const contentType = (finalResponse.headers.get("content-type") || "").toLowerCase();
      const iframeAllowed = isFramingAllowed(finalResponse.headers);

      if (contentType.includes("application/pdf")) {
        const rawName = currentUrl.pathname.split("/").pop() || "modul-belajar.pdf";
        return res.json({
          kind: "pdf",
          finalUrl: currentUrl.href,
          filename: rawName,
          previewUrl: `/api/module-bank/preview-pdf?url=${encodeURIComponent(currentUrl.href)}`,
        });
      }

      if (
        contentType.includes("image/png") ||
        contentType.includes("image/jpeg") ||
        contentType.includes("image/jpg") ||
        contentType.includes("image/webp") ||
        contentType.includes("image/gif")
      ) {
        const len = Number(finalResponse.headers.get("content-length") || 0);
        if (len > MAX_IMAGE_BYTES) {
          return res.json({
            kind: "fallback",
            finalUrl: currentUrl.href,
            reason: "Ukuran gambar modul melebihi 5 MB.",
          });
        }
        const buf = Buffer.from(await finalResponse.arrayBuffer());
        if (buf.length > MAX_IMAGE_BYTES) {
          return res.json({
            kind: "fallback",
            finalUrl: currentUrl.href,
            reason: "Ukuran gambar modul melebihi 5 MB.",
          });
        }
        const mime = contentType.split(";")[0].trim();
        return res.json({
          kind: "image",
          finalUrl: currentUrl.href,
          dataUrl: `data:${mime};base64,${buf.toString("base64")}`,
        });
      }

      if (
        contentType.includes("text/") ||
        contentType.includes("application/xhtml") ||
        contentType.includes("application/octet-stream") ||
        !contentType
      ) {
        const reader = finalResponse.body?.getReader();
        const chunks: Uint8Array[] = [];
        let total = 0;
        if (reader) {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (!value) continue;
            total += value.byteLength;
            if (total > MAX_RESOURCE_TEXT_BYTES) {
              await reader.cancel().catch(() => undefined);
              break;
            }
            chunks.push(value);
          }
        } else {
          const arr = await finalResponse.arrayBuffer();
          chunks.push(new Uint8Array(arr.slice(0, MAX_RESOURCE_TEXT_BYTES)));
        }
        const buf = Buffer.concat(chunks);

        if (hasPdfMagicHeader(buf)) {
          const rawName = currentUrl.pathname.split("/").pop() || "modul-belajar.pdf";
          return res.json({
            kind: "pdf",
            finalUrl: currentUrl.href,
            filename: rawName,
            previewUrl: `/api/module-bank/preview-pdf?url=${encodeURIComponent(currentUrl.href)}`,
          });
        }

        const textBody = buf.toString("utf8");
        if (contentType.includes("text/markdown") || currentUrl.pathname.toLowerCase().endsWith(".md")) {
          return res.json({
            kind: "markdown",
            finalUrl: currentUrl.href,
            content: textBody.slice(0, 60_000),
          });
        }
        if (contentType.includes("text/plain")) {
          return res.json({
            kind: "text",
            finalUrl: currentUrl.href,
            content: textBody.slice(0, 60_000),
          });
        }
        if (contentType.includes("text/html") || contentType.includes("application/xhtml") || /<html|<body/i.test(textBody)) {
          const extracted = extractSanitizedHtmlPreview(textBody, currentUrl);
          return res.json({
            kind: "html",
            finalUrl: currentUrl.href,
            title: extracted.title,
            sanitizedHtml: extracted.sanitizedHtml,
            textExcerpt: extracted.textExcerpt,
            pdfLinks: extracted.pdfLinks,
            iframeAllowed,
          });
        }
      }

      return res.json({
        kind: "fallback",
        finalUrl: currentUrl.href,
        reason: "Konten tautan ini tidak mendukung pratinjau langsung di dalam modal.",
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Pratinjau sumber modul belum dapat dimuat.";
      return res.json({
        kind: "fallback",
        finalUrl: typeof req.query.url === "string" ? req.query.url : "",
        reason: message,
      });
    }
  };
}
