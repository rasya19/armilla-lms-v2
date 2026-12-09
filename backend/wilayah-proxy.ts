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

function resolveBaseUrls(): string[] {
  const configured = (process.env.SIPUT_WILAYAH_API_URL || "").trim().replace(/\/+$/, "");
  const defaults = ["https://siput.id/api/wilayah", "https://siput.id/api/regions"];
  return configured ? [configured, ...defaults.filter((u) => u !== configured)] : defaults;
}

function buildCandidateUrls(level: "provinces" | "regencies" | "districts", parentId?: string): string[] {
  const bases = resolveBaseUrls();
  const urls: string[] = [];
  for (const base of bases) {
    if (level === "provinces") {
      urls.push(`${base}/provinces`);
      urls.push(`${base}/provinces.json`);
    } else if (level === "regencies" && parentId) {
      const encoded = encodeURIComponent(parentId);
      urls.push(`${base}/regencies?provinceId=${encoded}`);
      urls.push(`${base}/regencies/${encoded}`);
      urls.push(`${base}/regencies/${encoded}.json`);
    } else if (level === "districts" && parentId) {
      const encoded = encodeURIComponent(parentId);
      urls.push(`${base}/districts?regencyId=${encoded}`);
      urls.push(`${base}/districts/${encoded}`);
      urls.push(`${base}/districts/${encoded}.json`);
    }
  }
  return urls;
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

  const candidates = buildCandidateUrls(level, parentId);
  let lastError: unknown = null;

  for (const url of candidates) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const response = await fetcher(url, {
        headers: { accept: "application/json" },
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
    console.warn(`[WilayahProxy] Gagal mengambil data ${level} dari siput.id:`, lastError instanceof Error ? lastError.message : "unknown");
  }
  return [];
}

export function wilayahProxyRoutes(fetcher: typeof fetch = fetch) {
  const router = Router();

  router.get("/provinces", async (_req, res) => {
    res.setHeader("Cache-Control", "public, max-age=3600");
    const data = await fetchRegionsFromSiput("provinces", undefined, fetcher);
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
    res.setHeader("Cache-Control", "public, max-age=3600");
    const data = await fetchRegionsFromSiput("regencies", provinceId, fetcher);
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
    res.setHeader("Cache-Control", "public, max-age=3600");
    const data = await fetchRegionsFromSiput("districts", regencyId, fetcher);
    return res.json({ data });
  });

  return router;
}
