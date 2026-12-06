import { clearAuthCache } from "./authSessionCache";
import { invalidateCache } from "./schoolCache";

export const DEFAULT_FETCH_TIMEOUT_MS = 8000;
export const LOGIN_FETCH_TIMEOUT_MS = 30_000;
export const TENANT_BLOCKED_EVENT = "siput:tenant-blocked";

export type TenantBlockedDetail = {
  code: "TENANT_EXPIRED" | "TENANT_SUSPENDED";
  error: string;
  message: string;
  expiresAt: string | null;
};

export function isTenantBlockedPayload(
  body: unknown,
): body is {
  code?: string;
  error?: string;
  message?: string;
  expiresAt?: string | null;
} {
  if (!body || typeof body !== "object" || Array.isArray(body)) return false;
  const rec = body as Record<string, unknown>;
  const code = typeof rec.code === "string" ? rec.code : "";
  const err = typeof rec.error === "string" ? rec.error : "";
  return (
    code === "TENANT_EXPIRED" ||
    code === "TENANT_SUSPENDED" ||
    err === "TRIAL_EXPIRED" ||
    err === "TENANT_EXPIRED" ||
    err === "TENANT_SUSPENDED"
  );
}

export function readApiErrorMessage(body: unknown, fallback: string): string {
  if (!body || typeof body !== "object" || Array.isArray(body)) return fallback;
  const rec = body as Record<string, unknown>;
  if (typeof rec.message === "string" && rec.message.trim()) {
    return rec.message.trim();
  }
  if (typeof rec.error === "string" && rec.error.trim()) {
    if (rec.error === "TRIAL_EXPIRED" || rec.error === "TENANT_EXPIRED") {
      return "Masa uji coba lembaga telah berakhir. Silakan hubungi admin untuk aktivasi.";
    }
    if (rec.error === "TENANT_SUSPENDED") {
      return "Akses lembaga sedang dinonaktifkan oleh pengelola.";
    }
    return rec.error.trim();
  }
  return fallback;
}

export function emitTenantBlocked(detail: TenantBlockedDetail): void {
  clearAuthCache("sekolah");
  clearAuthCache("lms");
  invalidateCache();
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent<TenantBlockedDetail>(TENANT_BLOCKED_EVENT, { detail }));
  }
}

function resolveRequestUrl(input: RequestInfo | URL): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.pathname;
  if (typeof Request !== "undefined" && input instanceof Request) return input.url;
  return "";
}

export class FetchTimeoutError extends Error {
  constructor(message = "Koneksi ke server melebihi batas waktu (timeout). Silakan coba lagi.") {
    super(message);
    this.name = "FetchTimeoutError";
  }
}

export function isCallerAborted(error: unknown, callerSignal?: AbortSignal): boolean {
  if (callerSignal?.aborted) return true;
  if (error instanceof DOMException && error.name === "AbortError" && callerSignal?.aborted) {
    return true;
  }
  return false;
}

export function describeFetchError(
  error: unknown,
  fallback = "Permintaan ke server gagal. Silakan coba lagi.",
): string {
  if (error instanceof FetchTimeoutError) {
    return error.message;
  }
  if (error instanceof TypeError) {
    return "Server tidak dapat dihubungi. Periksa koneksi jaringan Anda lalu coba lagi.";
  }
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  return fallback;
}

export async function verifyLoginSession(scope: "sekolah" | "lms", expectedRole?: "SISWA" | "GURU"): Promise<void> {
  const response = await fetchWithTimeout(`/api/auth/${scope}/session`, { cache: "no-store" }, LOGIN_FETCH_TIMEOUT_MS);
  if (response.status === 401) {
    throw new Error("Login berhasil, tetapi sesi tidak tersimpan. Periksa pengaturan cookie browser lalu coba lagi.");
  }
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    throw new Error(readApiErrorMessage(body, "Sesi login belum dapat diverifikasi. Silakan coba lagi."));
  }
  const data: unknown = await response.json().catch(() => null);
  if (!data || typeof data !== "object" || !("nama" in data) || typeof data.nama !== "string" ||
      (scope === "lms" && (!("peran" in data) || data.peran !== expectedRole))) {
    throw new Error("Respons sesi login tidak valid. Silakan coba lagi.");
  }
}

export async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs = DEFAULT_FETCH_TIMEOUT_MS,
): Promise<Response> {
  const callerSignal = init.signal ?? undefined;
  if (callerSignal?.aborted) {
    throw new DOMException("The operation was aborted.", "AbortError");
  }

  const controller = new AbortController();
  let timedOut = false;

  const onCallerAbort = () => {
    controller.abort();
  };

  if (callerSignal) {
    callerSignal.addEventListener("abort", onCallerAbort, { once: true });
  }

  const timer = globalThis.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetch(input, {
      ...init,
      signal: controller.signal,
    });
    const url = resolveRequestUrl(input);
    const isLoginRequest =
      url.includes("/api/auth/sekolah/login") ||
      url.includes("/api/auth/lms/login") ||
      url.includes("/api/public/sekolah");
    if (
      !isLoginRequest &&
      (response.status === 403 || (response.status === 404 && url.includes("/api/tenant/context"))) &&
      response.headers.get("content-type")?.includes("application/json")
    ) {
      try {
        const cloned = response.clone();
        const body: unknown = await cloned.json();
        if (isTenantBlockedPayload(body)) {
          const isSuspended = body.code === "TENANT_SUSPENDED" || body.error === "TENANT_SUSPENDED";
          emitTenantBlocked({
            code: isSuspended ? "TENANT_SUSPENDED" : "TENANT_EXPIRED",
            error: typeof body.error === "string" ? body.error : isSuspended ? "TENANT_SUSPENDED" : "TRIAL_EXPIRED",
            message: readApiErrorMessage(
              body,
              isSuspended
                ? "Akses lembaga sedang dinonaktifkan oleh pengelola."
                : "Masa uji coba lembaga telah berakhir. Silakan hubungi admin untuk aktivasi.",
            ),
            expiresAt: typeof body.expiresAt === "string" ? body.expiresAt : null,
          });
        }
      } catch {
        // Ignore JSON parse issues on cloned response
      }
    }
    return response;
  } catch (error) {
    if (timedOut && !callerSignal?.aborted) {
      throw new FetchTimeoutError();
    }
    throw error;
  } finally {
    globalThis.clearTimeout(timer);
    if (callerSignal) {
      callerSignal.removeEventListener("abort", onCallerAbort);
    }
  }
}
