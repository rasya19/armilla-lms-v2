import { Router } from "express";

export type RegionOption = {
  id: string;
  name: string;
};

type CacheEntry = {
  expiresAt: number;
  items: RegionOption[];
};

const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const regionCache = new Map<string, CacheEntry>();

const REGION_CODE_RE = /^[0-9A-Za-z._-]{1,20}$/;

export function isValidRegionId(value: unknown): value is string {
  return typeof value === "string" && REGION_CODE_RE.test(value.trim());
}

export function normalizeRegionList(payload: unknown): RegionOption[] {
  const rawList = Array.isArray(payload)
    ? payload
    : payload && typeof payload === "object"
      ? ((payload as Record<string, unknown>).data ??
          (payload as Record<string, unknown>).provinces ??
          (payload as Record<string, unknown>).regencies ??
          (payload as Record<string, unknown>).districts ??
          (payload as Record<string, unknown>).items ??
          [])
      : [];

  if (!Array.isArray(rawList)) return [];

  const seen = new Set<string>();
  const normalized: RegionOption[] = [];
  for (const item of rawList) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const rawId = obj.id ?? obj.code ?? obj.kode;
    const rawName = obj.name ?? obj.nama ?? obj.label;
    const id = typeof rawId === "string" || typeof rawId === "number" ? String(rawId).trim() : "";
    const name = typeof rawName === "string" ? rawName.trim() : "";
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);
    normalized.push({ id, name });
  }
  return normalized.sort((a, b) => a.name.localeCompare(b.name, "id"));
}

type UpstreamCandidate = {
  url: string;
  useSiputAuth: boolean;
};

function resolveSiputBaseUrls(): string[] {
  const configured = (process.env.SIPUT_WILAYAH_API_URL || "").trim().replace(/\/+$/, "");
  const defaults = ["https://www.siput.id/api/wilayah", "https://www.siput.id/api/regions"];
  return configured ? [configured, ...defaults.filter((u) => u !== configured)] : defaults;
}

function formatDottedRegencyCode(code: string): string {
  const clean = code.trim();
  if (/^\d{4}$/.test(clean)) return `${clean.slice(0, 2)}.${clean.slice(2)}`;
  return clean;
}

function buildCandidateUrls(level: "provinces" | "regencies" | "districts", parentId?: string): UpstreamCandidate[] {
  const siputBases = resolveSiputBaseUrls();
  const candidates: UpstreamCandidate[] = [];

  for (const base of siputBases) {
    if (level === "provinces") {
      candidates.push({ url: `${base}/provinces`, useSiputAuth: true });
    } else if (level === "regencies" && parentId) {
      const encoded = encodeURIComponent(parentId);
      candidates.push({ url: `${base}/regencies?provinceId=${encoded}`, useSiputAuth: true });
      candidates.push({ url: `${base}/regencies/${encoded}`, useSiputAuth: true });
    } else if (level === "districts" && parentId) {
      const encoded = encodeURIComponent(parentId);
      candidates.push({ url: `${base}/districts?regencyId=${encoded}`, useSiputAuth: true });
      candidates.push({ url: `${base}/districts/${encoded}`, useSiputAuth: true });
    }
  }

  // Fallback publik resmi Kemendagri (wilayah.id) bila endpoint siput.id memerlukan sesi / tidak dapat diakses
  if (level === "provinces") {
    candidates.push({ url: "https://wilayah.id/api/provinces.json", useSiputAuth: false });
  } else if (level === "regencies" && parentId) {
    const encoded = encodeURIComponent(parentId.trim());
    candidates.push({ url: `https://wilayah.id/api/regencies/${encoded}.json`, useSiputAuth: false });
  } else if (level === "districts" && parentId) {
    const dotted = formatDottedRegencyCode(parentId);
    candidates.push({ url: `https://wilayah.id/api/districts/${encodeURIComponent(dotted)}.json`, useSiputAuth: false });
    if (dotted !== parentId.trim()) {
      candidates.push({ url: `https://wilayah.id/api/districts/${encodeURIComponent(parentId.trim())}.json`, useSiputAuth: false });
    }
  }

  return candidates;
}

export async function fetchRegionsFromSiput(
  level: "provinces" | "regencies" | "districts",
  parentId?: string,
  fetcher: typeof fetch = fetch,
): Promise<RegionOption[]> {
  const cacheKey = `${level}:${parentId ?? "root"}`;
  const cached = regionCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.items;
  }

  const siputToken = (process.env.SIPUT_WILAYAH_API_TOKEN || process.env.MASTER_PROVISION_SECRET || "").trim();
  const candidates = buildCandidateUrls(level, parentId);
  let lastError: unknown = null;

  for (const candidate of candidates) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const headers: Record<string, string> = { accept: "application/json" };
      if (candidate.useSiputAuth && siputToken) {
        headers.authorization = `Bearer ${siputToken}`;
      }
      const response = await fetcher(candidate.url, {
        headers,
        signal: controller.signal,
      });
      if (!response.ok) continue;
      const payload: unknown = await response.json().catch(() => null);
      const items = normalizeRegionList(payload);
      if (items.length > 0) {
        regionCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, items });
        return items;
      }
    } catch (error) {
      lastError = error;
    } finally {
      clearTimeout(timer);
    }
  }

  if (lastError) {
    console.warn(`[WilayahProxy] Gagal mengambil data ${level}:`, lastError instanceof Error ? lastError.message : "unknown");
  }
  return [];
}

export function wilayahProxyRoutes(fetcher: typeof fetch = fetch) {
  const router = Router();

  router.get("/provinces", async (_req, res) => {
    const data = await fetchRegionsFromSiput("provinces", undefined, fetcher);
    res.setHeader("Cache-Control", data.length > 0 ? "public, max-age=3600" : "no-store");
    return res.json({ data });
  });

  router.get(["/regencies", "/regencies/:provinceId"], async (req, res) => {
    const provinceId = typeof req.params.provinceId === "string"
      ? req.params.provinceId.trim()
      : typeof req.query.provinceId === "string"
        ? req.query.provinceId.trim()
        : "";
    if (!isValidRegionId(provinceId)) {
      return res.status(400).json({ error: "Kode provinsi tidak valid." });
    }
    const data = await fetchRegionsFromSiput("regencies", provinceId, fetcher);
    res.setHeader("Cache-Control", data.length > 0 ? "public, max-age=3600" : "no-store");
    return res.json({ data });
  });

  router.get(["/districts", "/districts/:regencyId"], async (req, res) => {
    const regencyId = typeof req.params.regencyId === "string"
      ? req.params.regencyId.trim()
      : typeof req.query.regencyId === "string"
        ? req.query.regencyId.trim()
        : "";
    if (!isValidRegionId(regencyId)) {
      return res.status(400).json({ error: "Kode kabupaten/kota tidak valid." });
    }
    const data = await fetchRegionsFromSiput("districts", regencyId, fetcher);
    res.setHeader("Cache-Control", data.length > 0 ? "public, max-age=3600" : "no-store");
    return res.json({ data });
  });

  return router;
}
