export type RegistrationPlan = "Basic" | "Reguler" | "Pro" | "Standar" | "Tahunan" | "Enterprise";

export type StructuredRegion = {
  provinceId: string | null;
  provinceName: string | null;
  regencyId: string | null;
  regencyName: string | null;
  districtId: string | null;
  districtName: string | null;
};

export type Registration = Partial<StructuredRegion> & {
  namaSekolah: string;
  npsn: string;
  wilayah: string | null;
  namaKontak: string;
  emailKontak: string;
  teleponKontak: string;
  paket?: RegistrationPlan;
  nominalTahunan?: number;
  kodePromo?: string;
  promoNote?: string;
  promoDiscountAmount?: number;
};

function cleanOptionalField(value: unknown, maxLen: number): string | null | undefined {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > maxLen) return undefined;
  return trimmed;
}

export function parseStructuredRegion(record: Record<string, unknown>): StructuredRegion | null {
  const provinceId = cleanOptionalField(record.provinceId ?? record.provinceCode ?? record.provinsiId, 20);
  const provinceName = cleanOptionalField(record.provinceName ?? record.provinsi, 120);
  const regencyId = cleanOptionalField(record.regencyId ?? record.regencyCode ?? record.kabupatenId, 20);
  const regencyName = cleanOptionalField(record.regencyName ?? record.kabupatenKota ?? record.kabupaten, 120);
  const districtId = cleanOptionalField(record.districtId ?? record.districtCode ?? record.kecamatanId, 20);
  const districtName = cleanOptionalField(record.districtName ?? record.kecamatan, 120);

  if (
    provinceId === undefined ||
    provinceName === undefined ||
    regencyId === undefined ||
    regencyName === undefined ||
    districtId === undefined ||
    districtName === undefined
  ) {
    return null;
  }
  return { provinceId, provinceName, regencyId, regencyName, districtId, districtName };
}

export function formatStructuredRegionLabel(region: StructuredRegion): string | null {
  const parts = [region.districtName, region.regencyName, region.provinceName].filter((part): part is string => Boolean(part));
  return parts.length > 0 ? parts.join(", ").slice(0, 200) : null;
}

const planMap: Record<string, { plan: RegistrationPlan; nominalTahunan?: number }> = {
  basic: { plan: "Basic", nominalTahunan: 1650000 },
  "paket basic": { plan: "Basic", nominalTahunan: 1650000 },
  reguler: { plan: "Reguler", nominalTahunan: 1925000 },
  "paket reguler": { plan: "Reguler", nominalTahunan: 1925000 },
  pro: { plan: "Pro", nominalTahunan: 2200000 },
  "paket pro": { plan: "Pro", nominalTahunan: 2200000 },
  standar: { plan: "Standar" },
  "paket standar": { plan: "Standar" },
  standard: { plan: "Standar" },
  "paket standard": { plan: "Standar" },
  tahunan: { plan: "Tahunan" },
  "paket tahunan": { plan: "Tahunan" },
  enterprise: { plan: "Enterprise" },
  "paket enterprise": { plan: "Enterprise" },
  "tahunan/enterprise": { plan: "Enterprise" },
  "paket tahunan/enterprise": { plan: "Enterprise" },
};

export function parseRegistrationPlan(input: unknown): { plan: RegistrationPlan; nominalTahunan?: number } | undefined | null {
  if (input === undefined || input === null) return undefined;
  if (typeof input !== "string") return null;
  const normalized = input.trim().toLowerCase();
  if (!normalized) return undefined;
  return planMap[normalized] ?? null;
}

export function parseRegistration(input: unknown): Registration | null {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return null;
  const record = input as Record<string, unknown>;
  const { namaSekolah, npsn, wilayah, namaKontak, emailKontak, teleponKontak, paket, plan: rawPlan } = record;
  if (typeof namaSekolah !== "string" || typeof npsn !== "string" || typeof namaKontak !== "string" || typeof emailKontak !== "string" || typeof teleponKontak !== "string" || (wilayah !== undefined && wilayah !== null && typeof wilayah !== "string")) return null;
  const rawPromo = record.kodePromo !== undefined ? record.kodePromo : record.promoCode;
  if (rawPromo !== undefined && rawPromo !== null && typeof rawPromo !== "string") return null;
  const cleanedPromo = typeof rawPromo === "string" ? rawPromo.trim().toUpperCase().replace(/\s+/g, "") : "";
  if (cleanedPromo && (cleanedPromo.length < 3 || cleanedPromo.length > 40 || !/^[A-Z0-9_-]+$/.test(cleanedPromo))) return null;
  const plan = parseRegistrationPlan(paket !== undefined ? paket : rawPlan);
  if (plan === null) return null;
  const structuredRegion = parseStructuredRegion(record);
  if (!structuredRegion) return null;
  const nama = namaSekolah.trim();
  const kontak = namaKontak.trim();
  const email = emailKontak.trim().toLowerCase();
  const telepon = teleponKontak.trim();
  const nomor = npsn.trim().toUpperCase();
  const rawRegion = typeof wilayah === "string" ? wilayah.trim() : "";
  const composedRegion = rawRegion || formatStructuredRegionLabel(structuredRegion) || "";
  if (nama.length < 2 || nama.length > 200 || kontak.length < 2 || kontak.length > 120 || composedRegion.length > 200 || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^[+0-9 ()-]{6,30}$/.test(telepon) || !/^(?:\d{8}|[PK]\d{7})$/.test(nomor)) return null;
  const structuredEntries = Object.fromEntries(
    Object.entries(structuredRegion).filter(([, value]) => value !== null),
  ) as Partial<StructuredRegion>;
  return {
    namaSekolah: nama,
    npsn: nomor,
    wilayah: composedRegion || null,
    ...structuredEntries,
    namaKontak: kontak,
    emailKontak: email,
    teleponKontak: telepon,
    ...(plan ? { paket: plan.plan, ...(typeof plan.nominalTahunan === "number" ? { nominalTahunan: plan.nominalTahunan } : {}) } : {}),
    ...(cleanedPromo ? { kodePromo: cleanedPromo } : {}),
  };
}
