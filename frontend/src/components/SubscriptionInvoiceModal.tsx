import { useEffect } from "react";
import { createPortal } from "react-dom";
import { FileText, Printer, X } from "lucide-react";

export type SubscriptionInvoicePayload = {
  orderId: string;
  reference: string | null;
  planLabel: string;
  amount: number;
  status: string;
  paymentMethod: string | null;
  provider: string;
  createdAt: string | null;
  paidAt: string | null;
  schoolName: string;
  schoolNpsn: string | null;
  schoolSlug: string | null;
  expiresAt: string | null;
  bankInfo?: {
    bankName: string;
    accountNumber: string;
    accountHolder: string;
  } | null;
};

type SubscriptionInvoiceModalProps = {
  invoice: SubscriptionInvoicePayload | null;
  onClose: () => void;
};

const dateFormat = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

const dateTimeFormat = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "long",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

function formatRupiah(amount: number): string {
  return `Rp ${amount.toLocaleString("id-ID")}`;
}

function escapeHtml(text: string): string {
  return text.replace(
    /[&<>"']/g,
    (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch] ?? ch),
  );
}

function formatDateSafe(iso: string | null, withTime = false): string {
  if (!iso) return dateFormat.format(new Date());
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return withTime ? dateTimeFormat.format(parsed) : dateFormat.format(parsed);
}

function resolveInvoiceStatusMeta(status: string): {
  isPaid: boolean;
  label: string;
  badgeClass: string;
  printBg: string;
  printColor: string;
  printBorder: string;
} {
  const normalized = status.trim().toUpperCase();
  if (normalized === "PAID" || normalized === "LUNAS") {
    return {
      isPaid: true,
      label: "STATUS: LUNAS (PAID)",
      badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-300",
      printBg: "#d1fae5",
      printColor: "#065f46",
      printBorder: "#6ee7b7",
    };
  }
  if (normalized === "EXPIRED" || normalized === "KEDALUWARSA") {
    return {
      isPaid: false,
      label: "STATUS: KEDALUWARSA (EXPIRED)",
      badgeClass: "bg-rose-100 text-rose-800 border-rose-300",
      printBg: "#ffe4e6",
      printColor: "#9f1239",
      printBorder: "#fda4af",
    };
  }
  if (normalized === "FAILED" || normalized === "GAGAL") {
    return {
      isPaid: false,
      label: "STATUS: GAGAL (FAILED)",
      badgeClass: "bg-rose-100 text-rose-800 border-rose-300",
      printBg: "#ffe4e6",
      printColor: "#9f1239",
      printBorder: "#fda4af",
    };
  }
  return {
    isPaid: false,
    label: "STATUS: BELUM DIBAYAR (PENDING)",
    badgeClass: "bg-amber-100 text-amber-800 border-amber-300",
    printBg: "#fef3c7",
    printColor: "#92400e",
    printBorder: "#fcd34d",
  };
}

function formatMethodLabel(paymentMethod: string | null, provider: string): string {
  if (paymentMethod?.trim()) return paymentMethod.trim();
  const normalizedProvider = provider.trim().toLowerCase();
  if (normalizedProvider === "duitku") return "Duitku (QRIS / VA / E-Wallet)";
  if (normalizedProvider === "midtrans") return "Midtrans";
  return "Transfer / Konfirmasi Manual";
}

function buildPrintableInvoiceHtml(invoice: SubscriptionInvoicePayload, logoAbsUrl: string): string {
  const statusMeta = resolveInvoiceStatusMeta(invoice.status);
  const totalAmount = invoice.amount;
  const paidAmount = statusMeta.isPaid ? totalAmount : 0;
  const remainingAmount = Math.max(0, totalAmount - paidAmount);
  const issueDateStr = formatDateSafe(invoice.createdAt, false);
  const timeDetailStr = invoice.paidAt
    ? `Lunas: ${formatDateSafe(invoice.paidAt, true)}`
    : `Waktu: ${formatDateSafe(invoice.createdAt, true)}`;
  const activeUntilStr = invoice.expiresAt ? formatDateSafe(invoice.expiresAt, false) : "";
  const methodLabel = formatMethodLabel(invoice.paymentMethod, invoice.provider);
  const subdomainLabel = invoice.schoolSlug ? `${invoice.schoolSlug}.pkbm.siput.id` : "";
  const refDisplay = invoice.reference || invoice.orderId;

  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Invoice ${escapeHtml(invoice.orderId)}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 10mm 12mm;
    }
    * {
      box-sizing: border-box;
    }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #0f172a;
      font-family: Arial, Helvetica, sans-serif;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .sheet {
      width: 100%;
      max-width: 186mm;
      margin: 0 auto;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 16px;
      padding-bottom: 14px;
      border-bottom: 2px solid #cbd5e1;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 12px;
      min-width: 0;
    }
    .logo {
      width: 54px;
      height: 54px;
      border-radius: 10px;
      border: 1px solid #e2e8f0;
      padding: 4px;
      background: #ffffff;
      object-fit: contain;
      flex-shrink: 0;
    }
    .company-name {
      margin: 0;
      font-size: 17px;
      font-weight: 900;
      color: #0f172a;
      letter-spacing: -0.02em;
      line-height: 1.2;
    }
    .product-sub {
      margin: 2px 0 0;
      font-size: 11.5px;
      font-weight: 700;
      color: #0369a1;
    }
    .product-desc {
      margin: 2px 0 0;
      font-size: 10.5px;
      color: #64748b;
      line-height: 1.3;
    }
    .header-right {
      text-align: right;
      flex-shrink: 0;
    }
    .doc-pill {
      display: inline-block;
      font-size: 9.5px;
      font-weight: 800;
      letter-spacing: 0.06em;
      padding: 4px 11px;
      border-radius: 999px;
      background: #f0f9ff;
      color: #075985;
      border: 1px solid #bae6fd;
    }
    .inv-no {
      margin: 6px 0 0;
      font-family: "Courier New", Courier, monospace;
      font-size: 13px;
      font-weight: 900;
      color: #0f172a;
    }
    .inv-date {
      margin: 3px 0 0;
      font-size: 11px;
      color: #64748b;
    }
    .meta-card {
      display: flex;
      justify-content: space-between;
      gap: 24px;
      margin-top: 20px;
      padding: 14px 16px;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      background: #f8fafc;
      font-size: 11.5px;
    }
    .meta-col {
      flex: 1;
    }
    .meta-col.right {
      text-align: right;
    }
    .meta-label {
      display: block;
      font-size: 9.5px;
      font-weight: 700;
      letter-spacing: 0.06em;
      color: #94a3b8;
      text-transform: uppercase;
      margin-bottom: 4px;
    }
    .meta-title {
      margin: 0;
      font-size: 13.5px;
      font-weight: 700;
      color: #0f172a;
    }
    .meta-line {
      margin: 3px 0 0;
      color: #475569;
      line-height: 1.4;
    }
    .meta-muted {
      margin: 3px 0 0;
      color: #64748b;
      font-size: 10.5px;
    }
    .mono {
      font-family: "Courier New", Courier, monospace;
    }
    .status-pill {
      display: inline-block;
      margin-top: 6px;
      padding: 3px 10px;
      border-radius: 999px;
      font-size: 9.5px;
      font-weight: 800;
      background: ${statusMeta.printBg};
      color: ${statusMeta.printColor};
      border: 1px solid ${statusMeta.printBorder};
    }
    table.items {
      width: 100%;
      border-collapse: collapse;
      margin-top: 20px;
      font-size: 11.5px;
      border: 1px solid #cbd5e1;
    }
    table.items th {
      background: #f1f5f9;
      color: #334155;
      font-weight: 700;
      padding: 10px 12px;
      border-bottom: 1px solid #cbd5e1;
      text-align: left;
    }
    table.items td {
      padding: 10px 12px;
      border-bottom: 1px solid #e2e8f0;
      vertical-align: top;
    }
    .text-center { text-align: center !important; }
    .text-right { text-align: right !important; }
    .item-title {
      margin: 0;
      font-weight: 700;
      color: #0f172a;
      font-size: 12px;
    }
    .item-sub {
      margin: 3px 0 0;
      font-size: 10.5px;
      color: #64748b;
      line-height: 1.45;
    }
    .pkg-accent {
      color: #0369a1;
      font-weight: 700;
    }
    .row-grand {
      background: #f8fafc;
      font-weight: 700;
    }
    .row-paid {
      background: #ecfdf5;
      color: #065f46;
      font-weight: 700;
    }
    .row-rem {
      background: ${remainingAmount > 0 ? "#fffbeb" : "#f8fafc"};
      color: ${remainingAmount > 0 ? "#92400e" : "#64748b"};
      font-weight: 700;
    }
    .sum-label {
      text-transform: uppercase;
      font-size: 9.5px;
      letter-spacing: 0.03em;
    }
    .sum-val {
      font-family: "Courier New", Courier, monospace;
      font-weight: 800;
      font-size: 12px;
    }
    table.footer-sign {
      width: 100%;
      margin-top: 28px;
      padding-top: 14px;
      border-top: 1px solid #e2e8f0;
      border-collapse: collapse;
    }
    table.footer-sign td {
      vertical-align: top;
      width: 50%;
    }
    .note-heading {
      margin: 0 0 5px;
      font-size: 11.5px;
      font-weight: 700;
      color: #1e293b;
    }
    .note-line {
      margin: 0 0 4px;
      font-size: 10.5px;
      color: #64748b;
      line-height: 1.5;
    }
    .sign-wrap {
      display: inline-block;
      text-align: right;
    }
    .sign-greet {
      margin: 0 0 64px;
      font-size: 11.5px;
      font-weight: 600;
      color: #334155;
    }
    .sign-name {
      margin: 0;
      font-size: 13px;
      font-weight: 700;
      text-decoration: underline;
      color: #0f172a;
      white-space: nowrap;
    }
    .sign-role {
      margin: 3px 0 0;
      font-size: 11px;
      font-weight: 700;
      color: #047857;
    }
    .sign-org {
      margin: 2px 0 0;
      font-size: 9.5px;
      color: #94a3b8;
    }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div class="brand">
        <img src="${escapeHtml(logoAbsUrl)}" alt="Logo SIPUT PKBM" class="logo" onerror="this.style.display='none'" />
        <div>
          <h1 class="company-name">PT RASYATECH DIGITAL ZENITH</h1>
          <p class="product-sub">SIPUT PKBM &bull; Sistem Informasi Terpadu</p>
          <p class="product-desc">Platform SaaS LMS Pendidikan Kesetaraan (Paket A, B, C) se-Indonesia (pkbm.siput.id)</p>
        </div>
      </div>
      <div class="header-right">
        <span class="doc-pill">KWITANSI &amp; INVOICE RESMI</span>
        <p class="inv-no">${escapeHtml(invoice.orderId)}</p>
        <p class="inv-date">Tanggal: ${escapeHtml(issueDateStr)}</p>
      </div>
    </div>

    <div class="meta-card">
      <div class="meta-col">
        <span class="meta-label">Penerbit / Master Admin:</span>
        <p class="meta-title">PT Rasyatech Digital Zenith</p>
        <p class="meta-line">Founder &amp; Dev: <strong>Ismanto Sukma Juliansyah, SE.</strong></p>
        <p class="meta-muted">Kuningan, Jawa Barat, Indonesia</p>
        <p class="meta-muted">Email: adminrasyatech@gmail.com</p>
      </div>
      <div class="meta-col right">
        <span class="meta-label">Ditagihkan Kepada:</span>
        <p class="meta-title">${escapeHtml(invoice.schoolName)}</p>
        <p class="meta-line">NPSN: <strong class="mono">${escapeHtml(invoice.schoolNpsn || "-")}</strong></p>
        ${subdomainLabel ? `<p class="meta-muted mono">${escapeHtml(subdomainLabel)}</p>` : ""}
        <div><span class="status-pill">${escapeHtml(statusMeta.label)}</span></div>
        <p class="meta-muted" style="margin-top:5px">${escapeHtml(timeDetailStr)}</p>
      </div>
    </div>

    <table class="items">
      <thead>
        <tr>
          <th>Deskripsi Layanan</th>
          <th class="text-center" style="width:155px">Durasi &amp; Metode</th>
          <th class="text-right" style="width:150px">Harga Lisensi</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>
            <p class="item-title">Lisensi SaaS Platform SIPUT PKBM (Langganan Instansi)</p>
            <p class="item-sub">
              Paket: <span class="pkg-accent">${escapeHtml(invoice.planLabel)}</span>
              &bull; Akses penuh portal LMS multi-tenant, E-Modul, CBT, E-Raport &amp; SKL
              ${activeUntilStr ? `<br/>Masa aktif layanan s.d. ${escapeHtml(activeUntilStr)}` : ""}
            </p>
          </td>
          <td class="text-center">
            <div style="font-weight:700;color:#0f172a">12 Bulan (365 Hari)</div>
            <div style="font-size:10px;color:#64748b;margin-top:2px">${escapeHtml(methodLabel)}</div>
          </td>
          <td class="text-right sum-val">${escapeHtml(formatRupiah(totalAmount))}</td>
        </tr>
        <tr class="row-grand">
          <td colspan="2" class="text-right sum-label">Grand Total / Total Tagihan:</td>
          <td class="text-right sum-val">${escapeHtml(formatRupiah(totalAmount))}</td>
        </tr>
        <tr class="row-paid">
          <td colspan="2" class="text-right sum-label">Jumlah Dibayar (Masuk):</td>
          <td class="text-right sum-val">${escapeHtml(formatRupiah(paidAmount))}</td>
        </tr>
        <tr class="row-rem">
          <td colspan="2" class="text-right sum-label">Sisa Kekurangan Tagihan:</td>
          <td class="text-right sum-val">${escapeHtml(formatRupiah(remainingAmount))}</td>
        </tr>
      </tbody>
    </table>

    ${
      invoice.bankInfo
        ? `<div style="margin-top:14px;border:1px solid #bae6fd;background:#f0f9ff;border-radius:10px;padding:10px 14px;display:flex;justify-content:space-between;align-items:center;gap:12px;font-size:11px">
      <div>
        <div style="font-size:9.5px;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;color:#0c4a6e">Rekening Tujuan Pembayaran Resmi:</div>
        <div style="margin-top:2px"><strong>${escapeHtml(invoice.bankInfo.bankName)}</strong> &bull; <span class="mono" style="font-weight:700;color:#075985">${escapeHtml(invoice.bankInfo.accountNumber)}</span></div>
      </div>
      <div style="color:#475569;text-align:right">a.n. <strong style="color:#0f172a">${escapeHtml(invoice.bankInfo.accountHolder)}</strong></div>
    </div>`
        : ""
    }

    <table class="footer-sign">
      <tr>
        <td style="padding-right:20px">
          <p class="note-heading">Keterangan:</p>
          <p class="note-line">&bull; Kwitansi &amp; Invoice ini diterbitkan secara otomatis dan sah sebagai bukti resmi administrasi pembayaran lisensi SaaS SIPUT PKBM (termasuk untuk pertanggungjawaban dana BOP / BOS).</p>
          <p class="note-line">&bull; Layanan SaaS aktif sesuai masa aktif paket langganan yang dipilih.</p>
          <p class="note-line mono" style="color:#94a3b8;margin-top:6px">Ref: ${escapeHtml(refDisplay)}</p>
        </td>
        <td class="text-right" style="padding-left:20px">
          <div class="sign-wrap">
            <p class="sign-greet">Hormat Kami,</p>
            <p class="sign-name">Ismanto Sukma Juliansyah, SE.</p>
            <p class="sign-role">Direktur Utama &amp; Master Admin</p>
            <p class="sign-org">PT. Rasyatech Digital Zenith</p>
          </div>
        </td>
      </tr>
    </table>
  </div>
</body>
</html>`;
}

export function SubscriptionInvoiceModal({ invoice, onClose }: SubscriptionInvoiceModalProps) {
  useEffect(() => {
    if (!invoice) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [invoice, onClose]);

  if (!invoice || typeof document === "undefined") return null;

  const statusMeta = resolveInvoiceStatusMeta(invoice.status);
  const totalAmount = invoice.amount;
  const paidAmount = statusMeta.isPaid ? totalAmount : 0;
  const remainingAmount = Math.max(0, totalAmount - paidAmount);
  const issueDateStr = formatDateSafe(invoice.createdAt, false);
  const timeDetailStr = invoice.paidAt
    ? `Lunas: ${formatDateSafe(invoice.paidAt, true)}`
    : `Waktu: ${formatDateSafe(invoice.createdAt, true)}`;
  const activeUntilStr = invoice.expiresAt ? formatDateSafe(invoice.expiresAt, false) : "";
  const methodLabel = formatMethodLabel(invoice.paymentMethod, invoice.provider);
  const subdomainLabel = invoice.schoolSlug ? `${invoice.schoolSlug}.pkbm.siput.id` : "";
  const refDisplay = invoice.reference || invoice.orderId;

  function handlePrintDirect() {
    if (!invoice) return;
    const logoAbsUrl = `${window.location.origin}/icons/siput-pkbm-logo.png`;
    const html = buildPrintableInvoiceHtml(invoice, logoAbsUrl);

    const iframe = document.createElement("iframe");
    iframe.setAttribute("aria-hidden", "true");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    iframe.style.visibility = "hidden";
    document.body.appendChild(iframe);

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      window.setTimeout(() => {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      }, 250);
    };

    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc || !iframe.contentWindow) {
      cleanup();
      window.print();
      return;
    }

    doc.open();
    doc.write(html);
    doc.close();

    const triggerPrint = () => {
      try {
        const win = iframe.contentWindow;
        if (!win) {
          cleanup();
          return;
        }
        win.addEventListener("afterprint", cleanup, { once: true });
        win.focus();
        win.print();
        window.setTimeout(cleanup, 60_000);
      } catch {
        cleanup();
      }
    };

    const images = Array.from(doc.images);
    if (images.length === 0 || images.every((img) => img.complete)) {
      window.setTimeout(triggerPrint, 80);
    } else {
      let pending = images.length;
      const onSettled = () => {
        pending -= 1;
        if (pending <= 0) window.setTimeout(triggerPrint, 80);
      };
      images.forEach((img) => {
        if (img.complete) {
          onSettled();
        } else {
          img.addEventListener("load", onSettled, { once: true });
          img.addEventListener("error", onSettled, { once: true });
        }
      });
      window.setTimeout(triggerPrint, 1200);
    }
  }

  return createPortal(
    <div
      id="subscription-invoice-modal"
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/70 p-3 backdrop-blur-sm sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="subscription-invoice-title"
    >
      <div
        onClick={(event) => event.stopPropagation()}
        className="relative flex max-h-[94vh] w-full max-w-4xl flex-col rounded-3xl border border-slate-200 bg-white shadow-2xl"
      >
        {/* Top Action Bar */}
        <div className="no-print flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-t-3xl border-b border-slate-200 bg-slate-50/90 px-6 py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-700">
              <FileText className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h3 id="subscription-invoice-title" className="text-sm font-bold text-slate-900">
                Kwitansi &amp; Invoice Resmi — SIPUT PKBM
              </h3>
              <p className="truncate font-mono text-[11px] text-slate-500">{invoice.orderId}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePrintDirect}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-sky-700 active:scale-95"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Cetak / Simpan PDF (A4)</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup pratinjau invoice"
              title="Tutup"
              className="cursor-pointer rounded-xl p-2 text-slate-500 transition hover:bg-slate-200 hover:text-slate-700"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Printable Document Preview — Aligned with rasyatech-master-admin */}
        <div className="flex-1 overflow-y-auto">
          <div
            className="mx-auto w-full max-w-4xl bg-white p-6 text-black sm:p-8"
            style={{ fontFamily: "Arial, Helvetica, sans-serif" }}
          >
            {/* 1. Header */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-b-2 border-slate-300 pb-4">
              <div className="flex min-w-0 items-center gap-3.5">
                <img
                  src="/icons/siput-pkbm-logo.png"
                  alt="Logo SIPUT PKBM"
                  className="h-14 w-14 shrink-0 rounded-xl border border-slate-200 bg-white p-1 object-contain"
                  onError={(event) => {
                    event.currentTarget.style.display = "none";
                  }}
                />
                <div className="min-w-0">
                  <h1 className="text-lg font-black leading-tight tracking-tight text-slate-900">
                    PT RASYATECH DIGITAL ZENITH
                  </h1>
                  <p className="mt-0.5 text-xs font-bold text-sky-700">
                    SIPUT PKBM • Sistem Informasi Terpadu
                  </p>
                  <p className="mt-0.5 text-[11px] leading-tight text-slate-500">
                    Platform SaaS LMS Pendidikan Kesetaraan (Paket A, B, C) se-Indonesia (pkbm.siput.id)
                  </p>
                </div>
              </div>
              <div className="shrink-0 text-right">
                <span className="inline-block rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-[10px] font-black tracking-wider text-sky-800">
                  KWITANSI &amp; INVOICE RESMI
                </span>
                <p className="mt-1 font-mono text-sm font-black text-slate-900">{invoice.orderId}</p>
                <p className="mt-0.5 text-xs text-slate-500">Tanggal: {issueDateStr}</p>
              </div>
            </div>

            {/* 2. Informasi Penerbit & Tujuan */}
            <div className="mt-6 grid grid-cols-1 gap-6 rounded-xl border border-slate-200 bg-slate-50/50 p-4 text-xs sm:grid-cols-2 sm:gap-8">
              <div>
                <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  PENERBIT / MASTER ADMIN:
                </span>
                <p className="text-sm font-bold text-slate-900">PT Rasyatech Digital Zenith</p>
                <p className="mt-0.5 text-slate-600">
                  Founder &amp; Dev:{" "}
                  <span className="font-semibold text-slate-800">Ismanto Sukma Juliansyah, SE.</span>
                </p>
                <p className="text-slate-500">Kuningan, Jawa Barat, Indonesia</p>
                <p className="text-slate-500">Email: adminrasyatech@gmail.com</p>
              </div>
              <div className="sm:text-right">
                <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  DITAGIHKAN KEPADA:
                </span>
                <p className="text-sm font-bold text-slate-900">{invoice.schoolName}</p>
                <p className="mt-0.5 text-slate-600">
                  NPSN: <span className="font-mono font-bold text-slate-800">{invoice.schoolNpsn || "-"}</span>
                </p>
                {subdomainLabel && (
                  <p className="mt-0.5 font-mono text-[11px] text-slate-500">{subdomainLabel}</p>
                )}
                <div className="mt-1.5 flex sm:justify-end">
                  <span
                    className={`inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${statusMeta.badgeClass}`}
                  >
                    {statusMeta.label}
                  </span>
                </div>
                <p className="mt-1 text-[10px] text-slate-400">{timeDetailStr}</p>
              </div>
            </div>

            {/* 3. Tabel Rincian */}
            <div className="mt-6 overflow-x-auto">
              <table
                className="w-full border border-slate-300 text-left text-xs"
                style={{ borderCollapse: "collapse" }}
              >
                <thead>
                  <tr className="border-b border-slate-300 bg-slate-100 font-bold text-slate-700">
                    <th className="p-3">Deskripsi Layanan</th>
                    <th className="p-3 text-center" style={{ width: "165px" }}>
                      Durasi &amp; Metode
                    </th>
                    <th className="p-3 text-right" style={{ width: "160px" }}>
                      Harga Lisensi
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b border-slate-200">
                    <td className="p-3">
                      <p className="text-xs font-bold text-slate-900">
                        Lisensi SaaS Platform SIPUT PKBM (Langganan Instansi)
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        Paket: <span className="font-bold text-sky-700">{invoice.planLabel}</span> • Akses penuh portal
                        LMS multi-tenant, E-Modul, CBT, E-Raport &amp; SKL
                        {activeUntilStr ? ` • Masa aktif s.d. ${activeUntilStr}` : ""}
                      </p>
                    </td>
                    <td className="p-3 text-center">
                      <p className="font-semibold text-slate-800">12 Bulan (365 Hari)</p>
                      <p className="mt-0.5 text-[11px] text-slate-500">{methodLabel}</p>
                    </td>
                    <td className="p-3 text-right font-mono font-bold text-slate-900">
                      {formatRupiah(totalAmount)}
                    </td>
                  </tr>
                  <tr className="border-b border-slate-200 bg-slate-50 font-bold">
                    <td colSpan={2} className="p-3 text-right text-[10px] uppercase text-slate-600">
                      Grand Total / Total Tagihan:
                    </td>
                    <td className="p-3 text-right font-mono text-xs font-bold text-slate-900">
                      {formatRupiah(totalAmount)}
                    </td>
                  </tr>
                  <tr className="border-b border-emerald-100 bg-emerald-50/50 font-bold text-emerald-800">
                    <td colSpan={2} className="p-3 text-right text-[10px] uppercase">
                      Jumlah Dibayar (Masuk):
                    </td>
                    <td className="p-3 text-right font-mono text-xs font-bold text-emerald-700">
                      {formatRupiah(paidAmount)}
                    </td>
                  </tr>
                  <tr
                    className={`font-bold ${
                      remainingAmount > 0 ? "bg-amber-50/60 text-amber-900" : "bg-slate-50/30 text-slate-500"
                    }`}
                  >
                    <td colSpan={2} className="p-3 text-right text-[10px] uppercase">
                      Sisa Kekurangan Tagihan:
                    </td>
                    <td
                      className={`p-3 text-right font-mono text-xs font-bold ${
                        remainingAmount > 0 ? "text-amber-800" : "text-slate-400"
                      }`}
                    >
                      {formatRupiah(remainingAmount)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Info Rekening Tujuan Pembayaran Resmi (dari Master Admin) */}
            {invoice.bankInfo && (
              <div className="mt-4 flex flex-col justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50/40 px-4 py-3 text-xs sm:flex-row sm:items-center">
                <div>
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-sky-900">
                    Rekening Tujuan Pembayaran Resmi:
                  </span>
                  <span className="font-bold text-slate-900">{invoice.bankInfo.bankName}</span>
                  {" • "}
                  <span className="font-mono font-bold text-sky-800">{invoice.bankInfo.accountNumber}</span>
                </div>
                <div className="text-[11px] text-slate-600">
                  a.n. <strong className="text-slate-900">{invoice.bankInfo.accountHolder}</strong>
                </div>
              </div>
            )}

            {/* 4. Footer & Ruang TTD */}
            <table className="mt-8 w-full border-t border-slate-200 pt-4">
              <tbody>
                <tr>
                  <td className="w-1/2 pr-6 pt-4 align-top text-left">
                    <p className="mb-1 text-xs font-bold text-slate-800">Keterangan:</p>
                    <p className="text-[11px] leading-relaxed text-slate-500">
                      • Kwitansi &amp; Invoice ini diterbitkan secara otomatis dan sah sebagai bukti resmi administrasi
                      pembayaran lisensi SaaS SIPUT PKBM (termasuk untuk pertanggungjawaban dana BOP / BOS).
                    </p>
                    <p className="text-[11px] leading-relaxed text-slate-500">
                      • Layanan SaaS aktif sesuai masa aktif paket langganan yang dipilih.
                    </p>
                    <p className="mt-1.5 font-mono text-[11px] text-slate-400">Ref: {refDisplay}</p>
                  </td>
                  <td className="w-1/2 pl-6 pt-4 align-top text-right">
                    <div className="inline-block text-right">
                      <p className="text-xs font-medium text-slate-700" style={{ marginBottom: "68px" }}>
                        Hormat Kami,
                      </p>
                      <div>
                        <p className="whitespace-nowrap text-sm font-bold text-slate-900 underline">
                          Ismanto Sukma Juliansyah, SE.
                        </p>
                        <p className="mt-0.5 text-xs font-semibold text-emerald-700">
                          Direktur Utama &amp; Master Admin
                        </p>
                        <p className="text-[10px] text-slate-400">PT. Rasyatech Digital Zenith</p>
                      </div>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
