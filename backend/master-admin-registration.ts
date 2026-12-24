import type { Registration } from "./school-registration.js";
import { RegistrationDeliveryError } from "./registration-delivery-error.js";
import { TRIAL_DURATION_DAYS } from "./trial-utils.js";

const ALLOWED_REGISTRATION_PATHS = new Set(["/api/lms-registrations", "/api/pkbm-registrations"]);

function registrationEndpoint(value: string | undefined, production: boolean): URL | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    const normalizedPath = url.pathname.replace(/\/+$/, "");
    if (
      !ALLOWED_REGISTRATION_PATHS.has(normalizedPath) ||
      url.search ||
      url.hash ||
      url.username ||
      url.password ||
      (production
        ? url.protocol !== "https:"
        : url.protocol !== "https:" &&
          !(url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)))
    ) {
      return null;
    }
    return url;
  } catch {
    return null;
  }
}

export async function forwardRegistrationToMaster(
  registrationId: string,
  data: Registration & {
    subdomain?: string;
    isTrial?: boolean;
    trialDays?: number;
    expiresAt?: string;
  },
  options: {
    endpoint?: string;
    token?: string;
    production: boolean;
    fetcher?: typeof fetch;
  } = {
    endpoint: process.env.MASTER_ADMIN_REGISTRATION_URL,
    token: process.env.MASTER_ADMIN_REGISTRATION_TOKEN || process.env.MASTER_PROVISION_SECRET,
    production: process.env.NODE_ENV === "production",
  },
): Promise<void> {
  const endpoint = registrationEndpoint(options.endpoint, options.production);
  const bearerToken = options.token?.trim() || "";
  if (!endpoint || !bearerToken) {
    throw new RegistrationDeliveryError(
      503,
      "MASTER_ADMIN_REGISTRATION_UNAVAILABLE",
      "Integrasi ke Rasyatech Admin belum dikonfigurasi.",
    );
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4_500);
  try {
    const response = await (options.fetcher || fetch)(endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${bearerToken}`,
      },
      body: JSON.stringify({
        registrationId,
        institutionName: data.namaSekolah,
        npsn: data.npsn,
        region: data.wilayah,
        ...(data.provinceId ? { provinceId: data.provinceId } : {}),
        ...(data.provinceName ? { provinceName: data.provinceName } : {}),
        ...(data.regencyId ? { regencyId: data.regencyId } : {}),
        ...(data.regencyName ? { regencyName: data.regencyName } : {}),
        ...(data.districtId ? { districtId: data.districtId } : {}),
        ...(data.districtName ? { districtName: data.districtName } : {}),
        adminName: data.namaKontak,
        adminEmail: data.emailKontak,
        adminPhone: data.teleponKontak,
        ...(data.subdomain ? { subdomain: data.subdomain, slug: data.subdomain } : {}),
        ...(data.isTrial
          ? {
              isTrial: true,
              status: "TRIAL",
              trialDays: data.trialDays ?? TRIAL_DURATION_DAYS,
              ...(data.expiresAt ? { expiresAt: data.expiresAt } : {}),
            }
          : {}),
        ...(data.paket
          ? {
              plan: data.paket,
              paket: data.paket,
              ...(typeof data.nominalTahunan === "number"
                ? { annualPrice: data.nominalTahunan, nominalTahunan: data.nominalTahunan }
                : {}),
            }
          : {}),
        ...(data.kodePromo
          ? {
              promoCode: data.kodePromo,
              kodePromo: data.kodePromo,
              ...(typeof data.promoDiscountAmount === "number"
                ? { discountAmount: data.promoDiscountAmount }
                : {}),
              ...(data.promoNote ? { promoNote: data.promoNote } : {}),
            }
          : {}),
      }),
      signal: controller.signal,
    });
    const result: unknown = await response.json().catch(() => null);
    if (
      response.status === 409
    ) {
      throw new RegistrationDeliveryError(
        409,
        "MASTER_ADMIN_REGISTRATION_CONFLICT",
        "NPSN ini sudah terdaftar di Rasyatech Admin.",
      );
    }
    if (
      !response.ok ||
      typeof result !== "object" ||
      result === null ||
      !("success" in result) ||
      result.success !== true
    ) {
      throw new RegistrationDeliveryError(
        503,
        "MASTER_ADMIN_REGISTRATION_UNAVAILABLE",
        "Pendaftaran belum berhasil diteruskan ke Rasyatech Admin. Coba lagi nanti.",
      );
    }
  } catch (error) {
    if (error instanceof RegistrationDeliveryError) throw error;
    throw new RegistrationDeliveryError(
      503,
      "MASTER_ADMIN_REGISTRATION_UNAVAILABLE",
      controller.signal.aborted
        ? "Koneksi ke Rasyatech Admin timeout. Coba lagi nanti."
        : "Rasyatech Admin tidak dapat dihubungi. Coba lagi nanti.",
    );
  } finally {
    clearTimeout(timeout);
  }
}

export type { Registration };
