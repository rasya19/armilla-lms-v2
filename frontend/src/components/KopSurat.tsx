import type { SchoolProfile } from "./schoolProfile";

export type KopVisibleFieldKey = "yayasan" | "npsn" | "izin" | "akta" | "skKemenkumham" | "kontak";

export const KOP_FIELD_OPTIONS: Array<{ key: KopVisibleFieldKey; label: string }> = [
  { key: "yayasan", label: "Nama Yayasan" },
  { key: "npsn", label: "NPSN" },
  { key: "izin", label: "SK Izin Operasional" },
  { key: "akta", label: "Akta Notaris" },
  { key: "skKemenkumham", label: "SK Kemenkumham" },
  { key: "kontak", label: "Kontak (WA/Email/Web)" },
];

export const DEFAULT_KOP_VISIBLE_FIELDS: KopVisibleFieldKey[] = KOP_FIELD_OPTIONS.map((o) => o.key);

export function parseKopVisibleFields(raw?: string | null): Set<KopVisibleFieldKey> {
  if (raw === null || raw === undefined) {
    return new Set(DEFAULT_KOP_VISIBLE_FIELDS);
  }
  const trimmed = raw.trim();
  if (!trimmed) return new Set(["npsn"]);
  const validKeys = new Set<string>(DEFAULT_KOP_VISIBLE_FIELDS);
  const selected = trimmed
    .split(",")
    .map((s) => s.trim())
    .filter((s): s is KopVisibleFieldKey => validKeys.has(s));
  const result = new Set<KopVisibleFieldKey>(selected);
  result.add("npsn");
  return result;
}

export function serializeKopVisibleFields(keys: Set<KopVisibleFieldKey>): string {
  const locked = new Set(keys);
  locked.add("npsn");
  return DEFAULT_KOP_VISIBLE_FIELDS.filter((k) => locked.has(k)).join(",");
}

export function buildKopSuratProfile(
  kopSurat?: Partial<SchoolProfile> | null,
  fallback?: {
    nama: string;
    npsn?: string | null;
    alamat?: string | null;
    kabupatenKota?: string | null;
    kepalaSekolah?: string | null;
    logoUrl?: string | null;
  },
): SchoolProfile {
  return {
    nama: kopSurat?.nama?.trim() || fallback?.nama?.trim() || "PKBM",
    npsn: kopSurat?.npsn ?? fallback?.npsn ?? null,
    namaYayasan: kopSurat?.namaYayasan ?? null,
    skIzinOperasional: kopSurat?.skIzinOperasional ?? null,
    aktaNotaris: kopSurat?.aktaNotaris ?? null,
    skKemenkumham: kopSurat?.skKemenkumham ?? null,
    kopStyle: kopSurat?.kopStyle ?? "modern",
    kopVisibleFields: kopSurat?.kopVisibleFields ?? null,
    alamatLengkap: kopSurat?.alamatLengkap ?? fallback?.alamat ?? null,
    kabupatenKota: kopSurat?.kabupatenKota ?? fallback?.kabupatenKota ?? null,
    provinsi: kopSurat?.provinsi ?? null,
    teleponWa: kopSurat?.teleponWa ?? null,
    emailSekolah: kopSurat?.emailSekolah ?? null,
    websiteSekolah: kopSurat?.websiteSekolah ?? null,
    logoUrl: kopSurat?.logoUrl ?? fallback?.logoUrl ?? null,
    logoYayasanUrl: kopSurat?.logoYayasanUrl ?? null,
    namaKetuaPkbm: kopSurat?.namaKetuaPkbm ?? fallback?.kepalaSekolah ?? null,
  };
}

function escapeHtmlText(text: string): string {
  return text.replace(
    /[&<>"']/g,
    (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch] ?? ch),
  );
}

/**
 * Generates printable HTML markup for the official institutional Kop Surat
 * (used by printable exam sheets, invoices, and standalone A4 print windows).
 */
export function renderKopSuratHtml(profile: SchoolProfile): string {
  const visible = parseKopVisibleFields(profile.kopVisibleFields);
  const address = [profile.alamatLengkap, profile.kabupatenKota, profile.provinsi].filter(Boolean).join(", ");
  const contacts = visible.has("kontak")
    ? [
        profile.teleponWa ? `Telp/WA: ${profile.teleponWa}` : "",
        profile.emailSekolah ? `Email: ${profile.emailSekolah}` : "",
        profile.websiteSekolah || "",
      ]
        .filter(Boolean)
        .join(" | ")
    : "";
  const metaParts = [
    visible.has("npsn") && profile.npsn ? `NPSN: ${profile.npsn}` : "",
    visible.has("izin") && profile.skIzinOperasional ? `Izin Operasional: ${profile.skIzinOperasional}` : "",
  ].filter(Boolean);
  const yayasanText = visible.has("yayasan") ? profile.namaYayasan?.trim() || "" : "";

  const isClassic = profile.kopStyle === "klasik";
  const hasRightLogo = Boolean(profile.logoYayasanUrl);
  const logoSize = isClassic ? 84 : 76;
  const logoMarkup = profile.logoUrl
    ? `<img src="${escapeHtmlText(profile.logoUrl)}" alt="Logo ${escapeHtmlText(profile.nama)}" style="width:${logoSize}px;height:${logoSize}px;object-fit:contain;" />`
    : `<div style="width:68px;height:68px;border-radius:999px;border:2px solid #1e293b;display:flex;align-items:center;justify-content:center;font-size:22px;font-weight:900;color:#0f172a;">${escapeHtmlText(profile.nama.charAt(0).toUpperCase())}</div>`;

  const rightLogoMarkup = hasRightLogo
    ? `<div style="width:${logoSize + 4}px;flex-shrink:0;display:flex;align-items:center;justify-content:center;"><img src="${escapeHtmlText(profile.logoYayasanUrl!)}" alt="Logo Yayasan" style="width:${logoSize}px;height:${logoSize}px;object-fit:contain;" /></div>`
    : `<div style="width:24px;flex-shrink:0;"></div>`;

  const gridCols = hasRightLogo ? `${logoSize + 4}px 1fr ${logoSize + 4}px` : `${logoSize + 4}px 1fr 24px`;
  const aktaLine = visible.has("akta") ? profile.aktaNotaris?.trim() || "" : "";
  const skKemenkumhamLine = visible.has("skKemenkumham") ? profile.skKemenkumham?.trim() || "" : "";

  if (isClassic) {
    return `<div style="padding:2px 4px 8px 4px;margin-bottom:18px;font-family:'Times New Roman',Times,Georgia,serif;color:#000;">
      <div style="display:grid;grid-template-columns:${gridCols};align-items:center;gap:12px;width:100%;">
        <div style="width:${logoSize + 4}px;flex-shrink:0;display:flex;align-items:center;justify-content:center;">${logoMarkup}</div>
        <div style="text-align:center;min-width:0;">
          ${yayasanText ? `<div style="font-size:17px;font-weight:700;text-transform:uppercase;letter-spacing:0.02em;color:#000;line-height:1.22;margin-bottom:2px;">${escapeHtmlText(yayasanText)}</div>` : ""}
          <div style="font-size:19px;font-weight:700;text-transform:uppercase;letter-spacing:0.02em;color:#000;line-height:1.22;margin-bottom:4px;">${escapeHtmlText(profile.nama)}</div>
          ${aktaLine ? `<div style="font-size:11.5px;color:#111;line-height:1.28;margin-top:2px;">${escapeHtmlText(aktaLine)}</div>` : ""}
          ${skKemenkumhamLine ? `<div style="font-size:11.5px;color:#111;line-height:1.28;margin-top:2px;">${escapeHtmlText(skKemenkumhamLine)}</div>` : ""}
          ${metaParts.length > 0 ? `<div style="font-size:11px;color:#111;line-height:1.28;margin-top:2px;">${escapeHtmlText(metaParts.join(" | "))}</div>` : ""}
          ${address ? `<div style="font-size:11.5px;color:#111;line-height:1.28;margin-top:2px;">${escapeHtmlText(address)}</div>` : ""}
          ${contacts ? `<div style="font-size:10.5px;color:#222;line-height:1.28;margin-top:2px;">${escapeHtmlText(contacts)}</div>` : ""}
        </div>
        ${rightLogoMarkup}
      </div>
      <div style="margin-top:8px;border-top:1px solid #000;border-bottom:3.5px solid #000;height:5px;"></div>
    </div>`;
  }

  return `<div style="border-bottom:4px double #0f172a;padding:2px 4px 12px 4px;margin-bottom:18px;">
    <div style="display:grid;grid-template-columns:${gridCols};align-items:center;gap:12px;width:100%;">
      <div style="width:${logoSize + 4}px;flex-shrink:0;display:flex;align-items:center;justify-content:center;">${logoMarkup}</div>
      <div style="text-align:center;min-width:0;">
        ${yayasanText ? `<div style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#334155;line-height:1.25;margin-bottom:2px;">${escapeHtmlText(yayasanText)}</div>` : ""}
        <div style="font-size:19px;font-weight:900;text-transform:uppercase;letter-spacing:0.03em;color:#0f172a;line-height:1.2;margin-bottom:4px;">${escapeHtmlText(profile.nama)}</div>
        ${aktaLine ? `<div style="font-size:10.5px;color:#334155;margin-top:2px;line-height:1.3;">${escapeHtmlText(aktaLine)}</div>` : ""}
        ${skKemenkumhamLine ? `<div style="font-size:10.5px;color:#334155;margin-top:2px;line-height:1.3;">${escapeHtmlText(skKemenkumhamLine)}</div>` : ""}
        ${metaParts.length > 0 ? `<div style="font-size:10.5px;font-weight:600;color:#334155;margin-top:2px;line-height:1.3;">${escapeHtmlText(metaParts.join(" | "))}</div>` : ""}
        ${address ? `<div style="font-size:10.5px;color:#334155;margin-top:2px;line-height:1.3;">${escapeHtmlText(address)}</div>` : ""}
        ${contacts ? `<div style="font-size:10px;color:#475569;margin-top:2px;line-height:1.3;">${escapeHtmlText(contacts)}</div>` : ""}
      </div>
      ${rightLogoMarkup}
    </div>
  </div>`;
}

export function KopSurat({ profile }: { profile: SchoolProfile }) {
  const visible = parseKopVisibleFields(profile.kopVisibleFields);
  const isClassic = profile.kopStyle === "klasik";
  const address = [profile.alamatLengkap, profile.kabupatenKota, profile.provinsi].filter(Boolean).join(", ");
  const contacts = visible.has("kontak")
    ? [
        profile.teleponWa && `Telp/WA: ${profile.teleponWa}`,
        profile.emailSekolah && `Email: ${profile.emailSekolah}`,
        profile.websiteSekolah,
      ]
        .filter(Boolean)
        .join(" | ")
    : "";
  const metaLine = [
    visible.has("npsn") && profile.npsn && `NPSN: ${profile.npsn}`,
    visible.has("izin") && profile.skIzinOperasional && `Izin Operasional: ${profile.skIzinOperasional}`,
  ]
    .filter(Boolean)
    .join(" | ");
  const yayasanText = visible.has("yayasan") ? profile.namaYayasan?.trim() || "" : "";
  const aktaLine = visible.has("akta") ? profile.aktaNotaris?.trim() || "" : "";
  const skKemenkumhamLine = visible.has("skKemenkumham") ? profile.skKemenkumham?.trim() || "" : "";
  const hasRightLogo = Boolean(profile.logoYayasanUrl);

  if (isClassic) {
    return (
      <div
        className="kop-surat w-full bg-white px-1 pt-1 text-black"
        style={{ fontFamily: '"Times New Roman", Times, Georgia, serif' }}
      >
        <div
          className={`grid w-full items-center gap-3 ${
            hasRightLogo
              ? "grid-cols-[76px_1fr_76px] sm:grid-cols-[90px_1fr_90px]"
              : "grid-cols-[76px_1fr_16px] sm:grid-cols-[90px_1fr_24px]"
          }`}
        >
          <div className="flex h-[76px] w-[76px] items-center justify-center sm:h-[90px] sm:w-[90px]">
            {profile.logoUrl ? (
              <img
                src={profile.logoUrl}
                alt={`Logo ${profile.nama}`}
                className="h-[76px] w-[76px] object-contain sm:h-[90px] sm:w-[90px]"
                referrerPolicy="no-referrer"
              />
            ) : (
              <span className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-black text-2xl font-bold text-black sm:h-20 sm:w-20">
                {profile.nama.charAt(0).toUpperCase()}
              </span>
            )}
          </div>
          <div className="min-w-0 text-center text-black">
            {yayasanText && (
              <p
                className="text-sm font-bold uppercase tracking-[0.02em] text-black sm:text-[18px]"
                style={{ lineHeight: 1.22, marginBottom: "2px" }}
              >
                {yayasanText}
              </p>
            )}
            <p
              className="text-base font-bold uppercase tracking-[0.02em] text-black sm:text-[20px]"
              style={{ lineHeight: 1.22, marginBottom: "4px" }}
            >
              {profile.nama}
            </p>
            {aktaLine && (
              <p className="text-[11px] text-slate-900 sm:text-[12px]" style={{ lineHeight: 1.28, marginTop: "2px" }}>
                {aktaLine}
              </p>
            )}
            {skKemenkumhamLine && (
              <p className="text-[11px] text-slate-900 sm:text-[12px]" style={{ lineHeight: 1.28, marginTop: "2px" }}>
                {skKemenkumhamLine}
              </p>
            )}
            {metaLine && (
              <p className="text-[10.5px] text-slate-900 sm:text-[11.5px]" style={{ lineHeight: 1.28, marginTop: "2px" }}>
                {metaLine}
              </p>
            )}
            {address && (
              <p className="text-[11px] text-slate-900 sm:text-[12px]" style={{ lineHeight: 1.28, marginTop: "2px" }}>
                {address}
              </p>
            )}
            {contacts && (
              <p className="break-words text-[10.5px] text-slate-800" style={{ lineHeight: 1.28, marginTop: "2px" }}>
                {contacts}
              </p>
            )}
          </div>
          <div
            className={`flex items-center justify-center justify-self-end ${
              hasRightLogo ? "h-[76px] w-[76px] sm:h-[90px] sm:w-[90px]" : "w-4 sm:w-6"
            }`}
          >
            {profile.logoYayasanUrl ? (
              <img
                src={profile.logoYayasanUrl}
                alt={`Logo ${profile.namaYayasan || "Yayasan"}`}
                className="h-[76px] w-[76px] object-contain sm:h-[90px] sm:w-[90px]"
                referrerPolicy="no-referrer"
              />
            ) : (
              <span aria-hidden="true" className="block h-full w-full" />
            )}
          </div>
        </div>
        <div
          className="mt-2.5 w-full"
          style={{ borderTop: "1px solid #000", borderBottom: "3.5px solid #000", height: "5px" }}
        />
      </div>
    );
  }

  return (
    <div className="kop-surat w-full border-b-4 border-double border-slate-900 bg-white px-1 pb-3.5 pt-1 text-slate-900">
      <div
        className={`grid w-full items-center gap-3 ${
          hasRightLogo
            ? "grid-cols-[72px_1fr_72px] sm:grid-cols-[84px_1fr_84px]"
            : "grid-cols-[72px_1fr_16px] sm:grid-cols-[84px_1fr_24px]"
        }`}
      >
        <div className="flex h-[72px] w-[72px] items-center justify-center sm:h-[84px] sm:w-[84px]">
          {profile.logoUrl ? (
            <img
              src={profile.logoUrl}
              alt={`Logo ${profile.nama}`}
              className="h-[72px] w-[72px] object-contain sm:h-[84px] sm:w-[84px]"
              referrerPolicy="no-referrer"
            />
          ) : (
            <span className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-slate-700 text-2xl font-black text-slate-900 sm:h-20 sm:w-20">
              {profile.nama.charAt(0).toUpperCase()}
            </span>
          )}
        </div>
        <div className="min-w-0 text-center">
          {yayasanText && (
            <p
              className="text-xs font-bold uppercase tracking-[0.08em] text-slate-700 sm:text-[13px]"
              style={{ lineHeight: 1.25, marginBottom: "2px" }}
            >
              {yayasanText}
            </p>
          )}
          <p
            className="text-base font-black uppercase tracking-wide text-slate-950 sm:text-[20px]"
            style={{ lineHeight: 1.2, marginBottom: "4px" }}
          >
            {profile.nama}
          </p>
          {aktaLine && (
            <p className="text-[10.5px] text-slate-700" style={{ lineHeight: 1.3, marginTop: "2px" }}>
              {aktaLine}
            </p>
          )}
          {skKemenkumhamLine && (
            <p className="text-[10.5px] text-slate-700" style={{ lineHeight: 1.3, marginTop: "2px" }}>
              {skKemenkumhamLine}
            </p>
          )}
          {metaLine && (
            <p
              className="text-[10.5px] font-semibold text-slate-700"
              style={{ lineHeight: 1.3, marginTop: "2px" }}
            >
              {metaLine}
            </p>
          )}
          {address && (
            <p
              className="text-[10.5px] text-slate-700"
              style={{ lineHeight: 1.3, marginTop: "2px" }}
            >
              {address}
            </p>
          )}
          {contacts && (
            <p
              className="break-words text-[10px] text-slate-600"
              style={{ lineHeight: 1.3, marginTop: "2px" }}
            >
              {contacts}
            </p>
          )}
        </div>
        <div
          className={`flex items-center justify-center justify-self-end ${
            hasRightLogo ? "h-[72px] w-[72px] sm:h-[84px] sm:w-[84px]" : "w-4 sm:w-6"
          }`}
        >
          {profile.logoYayasanUrl ? (
            <img
              src={profile.logoYayasanUrl}
              alt={`Logo ${profile.namaYayasan || "Yayasan"}`}
              className="h-[72px] w-[72px] object-contain sm:h-[84px] sm:w-[84px]"
              referrerPolicy="no-referrer"
            />
          ) : (
            <span aria-hidden="true" className="block h-full w-full" />
          )}
        </div>
      </div>
    </div>
  );
}
