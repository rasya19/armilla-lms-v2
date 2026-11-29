import type { SchoolProfile } from "./schoolProfile";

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
  const address = [profile.alamatLengkap, profile.kabupatenKota, profile.provinsi].filter(Boolean).join(", ");
  const contacts = [
    profile.teleponWa ? `Telp/WA: ${profile.teleponWa}` : "",
    profile.emailSekolah ? `Email: ${profile.emailSekolah}` : "",
    profile.websiteSekolah || "",
  ]
    .filter(Boolean)
    .join(" | ");
  const metaParts = [
    profile.npsn ? `NPSN: ${profile.npsn}` : "",
    profile.skIzinOperasional ? `Izin Operasional: ${profile.skIzinOperasional}` : "",
  ].filter(Boolean);

  const hasRightLogo = Boolean(profile.logoYayasanUrl);
  const logoMarkup = profile.logoUrl
    ? `<img src="${escapeHtmlText(profile.logoUrl)}" alt="Logo ${escapeHtmlText(profile.nama)}" style="width:76px;height:76px;object-fit:contain;" />`
    : `<div style="width:68px;height:68px;border-radius:999px;border:2px solid #1e293b;display:flex;align-items:center;justify-content:center;font-size:22px;font-weight:900;color:#0f172a;">${escapeHtmlText(profile.nama.charAt(0).toUpperCase())}</div>`;

  const rightLogoMarkup = hasRightLogo
    ? `<div style="width:80px;flex-shrink:0;display:flex;align-items:center;justify-content:center;"><img src="${escapeHtmlText(profile.logoYayasanUrl!)}" alt="Logo Yayasan" style="width:76px;height:76px;object-fit:contain;" /></div>`
    : `<div style="width:24px;flex-shrink:0;"></div>`;

  const gridCols = hasRightLogo ? "80px 1fr 80px" : "80px 1fr 24px";

  return `<div style="border-bottom:4px double #0f172a;padding:2px 4px 12px 4px;margin-bottom:18px;">
    <div style="display:grid;grid-template-columns:${gridCols};align-items:center;gap:12px;width:100%;">
      <div style="width:80px;flex-shrink:0;display:flex;align-items:center;justify-content:center;">${logoMarkup}</div>
      <div style="text-align:center;min-width:0;">
        ${profile.namaYayasan ? `<div style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#334155;line-height:1.25;margin-bottom:2px;">${escapeHtmlText(profile.namaYayasan)}</div>` : ""}
        <div style="font-size:19px;font-weight:900;text-transform:uppercase;letter-spacing:0.03em;color:#0f172a;line-height:1.2;margin-bottom:4px;">${escapeHtmlText(profile.nama)}</div>
        ${metaParts.length > 0 ? `<div style="font-size:10.5px;font-weight:600;color:#334155;margin-top:2px;line-height:1.3;">${escapeHtmlText(metaParts.join(" | "))}</div>` : ""}
        ${address ? `<div style="font-size:10.5px;color:#334155;margin-top:2px;line-height:1.3;">${escapeHtmlText(address)}</div>` : ""}
        ${contacts ? `<div style="font-size:10px;color:#475569;margin-top:2px;line-height:1.3;">${escapeHtmlText(contacts)}</div>` : ""}
      </div>
      ${rightLogoMarkup}
    </div>
  </div>`;
}

export function KopSurat({ profile }: { profile: SchoolProfile }) {
  const address = [profile.alamatLengkap, profile.kabupatenKota, profile.provinsi].filter(Boolean).join(", ");
  const contacts = [
    profile.teleponWa && `Telp/WA: ${profile.teleponWa}`,
    profile.emailSekolah && `Email: ${profile.emailSekolah}`,
    profile.websiteSekolah,
  ]
    .filter(Boolean)
    .join(" | ");
  const metaLine = [
    profile.npsn && `NPSN: ${profile.npsn}`,
    profile.skIzinOperasional && `Izin Operasional: ${profile.skIzinOperasional}`,
  ]
    .filter(Boolean)
    .join(" | ");
  const hasRightLogo = Boolean(profile.logoYayasanUrl);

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
          {profile.namaYayasan && (
            <p
              className="text-xs font-bold uppercase tracking-[0.08em] text-slate-700 sm:text-[13px]"
              style={{ lineHeight: 1.25, marginBottom: "2px" }}
            >
              {profile.namaYayasan}
            </p>
          )}
          <p
            className="text-base font-black uppercase tracking-wide text-slate-950 sm:text-[20px]"
            style={{ lineHeight: 1.2, marginBottom: "4px" }}
          >
            {profile.nama}
          </p>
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
