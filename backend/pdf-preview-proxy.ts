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
