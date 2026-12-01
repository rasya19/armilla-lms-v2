export const SCHOOL_IDENTITY_LOCK_ERROR =
  "Nama sekolah dan NPSN hanya dapat diinput satu kali saat pendaftaran dan dikunci permanen agar tidak dapat diubah atau dialihkan ke sekolah lain.";

export const LOCKED_NPSN_REQUIRED_ERROR =
  "NPSN wajib diisi saat pendaftaran (8 angka atau huruf P/K diikuti 7 angka) dan akan dikunci permanen setelah akun aktif.";

export function normalizeSchoolIdentityText(value: string | null | undefined): string {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim();
}

export function normalizeSchoolNpsn(value: string | null | undefined): string {
  if (typeof value !== "string") return "";
  return value.trim().toUpperCase();
}

/**
 * Checks whether an incoming request payload attempts to modify a school's
 * permanently locked `nama` or `npsn`.
 * - Omitting `nama`/`namaSekolah`/`institutionName`/`npsn` is allowed.
 * - Echoing the exact existing value is allowed (for full-form payloads).
 * - Sending any different value (including blanking/nulling an existing value
 *   or setting a new NPSN after registration) is rejected.
 */
export function detectLockedSchoolIdentityTampering(
  existing: { nama: string; npsn: string | null },
  payload: Record<string, unknown>,
): string | null {
  const existingName = normalizeSchoolIdentityText(existing.nama);
  const existingNpsn = normalizeSchoolNpsn(existing.npsn);

  for (const nameKey of ["nama", "namaSekolah", "institutionName"] as const) {
    if (!Object.prototype.hasOwnProperty.call(payload, nameKey)) continue;
    const raw = payload[nameKey];
    if (raw === undefined) continue;
    if (typeof raw !== "string") {
      return SCHOOL_IDENTITY_LOCK_ERROR;
    }
    const incomingName = normalizeSchoolIdentityText(raw);
    if (incomingName !== existingName) {
      return SCHOOL_IDENTITY_LOCK_ERROR;
    }
  }

  if (Object.prototype.hasOwnProperty.call(payload, "npsn") && payload.npsn !== undefined) {
    const rawNpsn = payload.npsn;
    if (rawNpsn !== null && typeof rawNpsn !== "string") {
      return SCHOOL_IDENTITY_LOCK_ERROR;
    }
    const incomingNpsn = normalizeSchoolNpsn(typeof rawNpsn === "string" ? rawNpsn : null);
    if (incomingNpsn !== existingNpsn) {
      return SCHOOL_IDENTITY_LOCK_ERROR;
    }
  }

  return null;
}

/**
 * Guarantees that `npsn` remains enabled in Kop Surat visible fields so an institution
 * cannot hide its locked NPSN from official printed documents.
 */
export function enforceNpsnInKopVisibleFields(raw: string | null): string | null {
  if (raw === null) return null;
  const parts = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (!parts.includes("npsn")) {
    parts.unshift("npsn");
  }
  return parts.join(",");
}
