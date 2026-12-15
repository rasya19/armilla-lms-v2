export type LastTenantPortal = {
  slug: string;
  nama?: string;
  updatedAt: number;
};

const LAST_TENANT_STORAGE_KEY = "siput_last_tenant_portal";
const KNOWN_BASE_DOMAINS = ["pkbm.siput.id", "rsch.my.id"] as const;

export function resolveBaseDomain(hostname?: string): string {
  const host = (hostname ?? (typeof window !== "undefined" ? window.location.hostname : "")).toLowerCase();
  const matched = KNOWN_BASE_DOMAINS.find(
    (domain) => host === domain || host === `www.${domain}` || host.endsWith(`.${domain}`),
  );
  return matched ?? "pkbm.siput.id";
}

/**
 * Extracts a safe DNS label slug from raw user input such as:
 * - "armilla"
 * - "armilla.pkbm.siput.id"
 * - "https://armilla.pkbm.siput.id/login"
 */
export function sanitizeSubdomainSlug(raw: string): string {
  let value = raw.trim().toLowerCase();
  if (!value) return "";

  value = value.replace(/^https?:\/\//i, "");
  value = value.split(/[/?#]/)[0] ?? "";
  value = value.replace(/^www\./i, "");

  for (const domain of KNOWN_BASE_DOMAINS) {
    if (value === domain) return "";
    if (value.endsWith(`.${domain}`)) {
      value = value.slice(0, -(domain.length + 1));
      break;
    }
  }

  // If user pasted another hostname with dots, take the first label
  if (value.includes(".")) {
    value = value.split(".")[0] ?? "";
  }

  const cleaned = value
    .replace(/[^a-z0-9-]+/g, "")
    .replace(/^-+|-+$/g, "")
    .slice(0, 63);

  return cleaned;
}

export function buildTenantPortalUrl(slug: string, path = "", baseDomain?: string): string {
  const cleanSlug = sanitizeSubdomainSlug(slug);
  const resolvedBase = baseDomain || resolveBaseDomain();
  const safePath = path.startsWith("/") ? path : path ? `/${path}` : "";
  if (!cleanSlug) {
    return `https://${resolvedBase}`;
  }
  return `https://${cleanSlug}.${resolvedBase}${safePath}`;
}

export function saveLastTenantPortal(entry: { slug: string; nama?: string }): void {
  const cleanSlug = sanitizeSubdomainSlug(entry.slug);
  if (!cleanSlug || typeof window === "undefined") return;
  try {
    const payload: LastTenantPortal = {
      slug: cleanSlug,
      nama: entry.nama?.trim() || undefined,
      updatedAt: Date.now(),
    };
    window.localStorage.setItem(LAST_TENANT_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function getLastTenantPortal(): LastTenantPortal | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(LAST_TENANT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LastTenantPortal> | null;
    const cleanSlug = typeof parsed?.slug === "string" ? sanitizeSubdomainSlug(parsed.slug) : "";
    if (!cleanSlug) return null;
    return {
      slug: cleanSlug,
      nama: typeof parsed?.nama === "string" && parsed.nama.trim() ? parsed.nama.trim() : undefined,
      updatedAt: typeof parsed?.updatedAt === "number" ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return null;
  }
}
