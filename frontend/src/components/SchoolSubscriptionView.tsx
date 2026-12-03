import { useCallback, useEffect, useState } from "react";
import {
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  Landmark,
  Loader2,
  Printer,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  WalletCards,
} from "lucide-react";
import { CardGridSkeleton, DashboardHero, TableSkeleton } from "./DashboardUI";
import { useTenantTheme } from "./TenantThemeProvider";
import { ADMIN_WA_DISPLAY, buildAdminWhatsappUrl, SUBSCRIPTION_PLANS, getPlanBySlug, resolvePlanSlug, type PlanSlug } from "./subscriptionPlans";
import { describeFetchError, fetchWithTimeout, isCallerAborted } from "./fetchWithTimeout";
import { sanitizeHttpUrl } from "../utils/safeUrl";
import {
  SubscriptionInvoiceModal,
  type InvoiceBankRecord,
  type InvoicePaymentRecord,
  type SubscriptionInvoicePayload,
} from "./SubscriptionInvoiceModal";
import { isTenantTrialStatus } from "./trialDates";

type MasterBillingStatusResponse = {
  success: boolean;
  source?: "master_admin" | "fallback";
  data?: {
    school: {
      id: string;
      npsn: string;
      name: string;
      subdomain: string;
      app_type: string;
      package: string;
    };
    subscription: {
      status: "trial" | "active" | "expired";
      expires_at: string | null;
      days_remaining: number | null;
      is_expiring_soon: boolean;
    };
    billing: {
      total_amount: number;
      paid_amount: number;
      remaining_amount: number;
      payment_status: "unpaid" | "partial" | "paid";
      invoices: Array<{
        id: string;
        number: string;
        title: string;
        issued_at: string;
        due_at: string | null;
        total_amount: number;
        paid_amount: number;
        remaining_amount: number;
        payment_status: "unpaid" | "partial" | "paid";
      }>;
      payments: InvoicePaymentRecord[];
    };
    banks: Array<{
      bank_name: string;
      account_number: string;
      account_holder: string;
      branch: string;
      type: string;
    }>;
    generated_at: string;
  };
};

type SubscriptionHistoryItem = {
  id: string;
  merchantOrderId: string;
  reference: string | null;
  provider: string;
  environment: string;
  plan: PlanSlug;
  planLabel: string;
  amount: number;
  paymentMethod: string | null;
  paymentUrl: string | null;
  status: string;
  paidAt: string | null;
  createdAt: string;
};

type BankAccountItem = {
  id: string;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  branch: string;
  type: string;
};

type SubscriptionStatusResponse = {
  sekolah: {
    id: string;
    nama: string;
    npsn?: string | null;
    slug: string;
    plan: PlanSlug;
    status: string;
    expiresAt: string | null;
    daysRemaining: number | null;
  };
  paymentGatewayReady: boolean;
  qrisDynamicReady?: boolean;
  qrisMerchantNmid?: string;
  paymentProvider: "duitku" | "midtrans" | "qris_dynamic" | "manual";
  duitkuEnv: "sandbox" | "production" | null;
  duitkuMerchantCode: string | null;
  whatsappReady: boolean;
  bankAccounts?: BankAccountItem[];
  riwayatPembayaran: SubscriptionHistoryItem[];
};

type DynamicQrisCheckoutResult = {
  orderId: string;
  reference: string;
  plan: PlanSlug;
  planLabel: string;
  paymentType: "FULL" | "DP";
  amount: number;
  merchantName: string;
  merchantCity: string | null;
  nmid: string | null;
  qrDataUrl: string;
  qrisPayload: string;
  expiresAt: string;
  reused?: boolean;
  message?: string;
};

const dateFormat = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

const dateTimeFormat = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

function formatRupiah(amount: number): string {
  return `Rp ${amount.toLocaleString("id-ID")}`;
}

function statusBadgeMeta(status: string, isDark: boolean): { label: string; className: string } {
  switch (status.toUpperCase()) {
    case "PAID":
      return {
        label: "LUNAS",
        className: isDark
          ? "border-emerald-400/35 bg-emerald-500/20 text-emerald-200"
          : "border-emerald-200 bg-emerald-50 text-emerald-800",
      };
    case "PENDING":
    case "MENUNGGU BAYAR":
    case "MENUNGGU_BAYAR":
      return {
        label: "MENUNGGU BAYAR",
        className: isDark
          ? "border-amber-400/35 bg-amber-500/20 text-amber-200"
          : "border-amber-200 bg-amber-50 text-amber-800",
      };
    case "EXPIRED":
      return {
        label: "KEDALUWARSA",
        className: isDark
          ? "border-rose-400/35 bg-rose-500/20 text-rose-200"
          : "border-rose-200 bg-rose-50 text-rose-800",
      };
    default:
      return {
        label: "GAGAL",
        className: isDark
          ? "border-rose-400/35 bg-rose-500/20 text-rose-200"
          : "border-rose-200 bg-rose-50 text-rose-800",
      };
  }
}

export function SchoolSubscriptionView({ onRefreshPlan }: { onRefreshPlan?: () => void }) {
  const isDark = useTenantTheme() === "dark";
  const [data, setData] = useState<SubscriptionStatusResponse | null>(null);
  const [masterBilling, setMasterBilling] = useState<MasterBillingStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedPlan, setSelectedPlan] = useState<PlanSlug>("pro");
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [qrisBusy, setQrisBusy] = useState(false);
  const [qrisResult, setQrisResult] = useState<DynamicQrisCheckoutResult | null>(null);
  const [copiedRef, setCopiedRef] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");
  const [confirmCancelOrderId, setConfirmCancelOrderId] = useState<string | null>(null);
  const [cancelingOrderId, setCancelingOrderId] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState("");
  const [copiedBankId, setCopiedBankId] = useState<string | null>(null);
  const [previewInvoice, setPreviewInvoice] = useState<SubscriptionInvoicePayload | null>(null);
  const [checkoutResult, setCheckoutResult] = useState<{
    orderId: string;
    reference: string | null;
    planLabel: string;
    amount: number;
    paymentUrl: string | null;
    mode: string;
    message: string;
  } | null>(null);

  const [returnOrderId] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    const params = new URLSearchParams(window.location.search);
    return params.get("payment") === "return" ? params.get("orderId") || "terbaru" : null;
  });

  const loadStatus = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError("");
    try {
      const [localRes, masterRes] = await Promise.allSettled([
        fetchWithTimeout("/api/sekolah/langganan/status", { cache: "no-store", signal }),
        fetchWithTimeout("/api/billing/status", { cache: "no-store", signal }, 10_000),
      ]);

      if (localRes.status === "rejected") {
        throw localRes.reason;
      }
      const body = (await localRes.value.json().catch(() => null)) as
        | (SubscriptionStatusResponse & { error?: string })
        | null;
      if (!localRes.value.ok || !body?.sekolah) {
        throw new Error(body?.error || "Status langganan belum dapat dimuat.");
      }
      setData(body);
      setSelectedPlan((prev) => prev || resolvePlanSlug(body.sekolah.plan));

      if (masterRes.status === "fulfilled" && masterRes.value.ok) {
        const billingBody = (await masterRes.value.json().catch(() => null)) as MasterBillingStatusResponse | null;
        if (billingBody?.success && billingBody.data) {
          setMasterBilling(billingBody);
        }
      }
    } catch (failure) {
      if (!isCallerAborted(failure, signal)) {
        setError(describeFetchError(failure, "Status langganan belum tersedia."));
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadStatus(controller.signal);
    return () => controller.abort();
  }, [loadStatus]);

  async function handleGenerateDynamicQris(options?: {
    orderId?: string;
    paymentType?: "FULL" | "DP";
    amount?: number;
    plan?: PlanSlug;
  }) {
    if (qrisBusy) return;
    setQrisBusy(true);
    setCheckoutError("");
    try {
      const targetPlan = options?.plan ?? selectedPlan;
      const res = await fetchWithTimeout(
        "/api/sekolah/langganan/qris-dinamis",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            plan: targetPlan,
            ...(options?.orderId ? { orderId: options.orderId } : {}),
            ...(options?.paymentType ? { paymentType: options.paymentType } : {}),
            ...(typeof options?.amount === "number" ? { amount: options.amount } : {}),
          }),
        },
        15_000,
      );
      const body = (await res.json().catch(() => null)) as (DynamicQrisCheckoutResult & { error?: string }) | null;
      if (!res.ok || !body?.qrDataUrl) {
        throw new Error(body?.error || "QRIS Dinamis belum dapat dibuat.");
      }
      setQrisResult(body);
      if (!body.reused) {
        await loadStatus();
      }
    } catch (failure) {
      setCheckoutError(describeFetchError(failure, "QRIS Dinamis belum dapat dibuat."));
    } finally {
      setQrisBusy(false);
    }
  }

  async function handleCheckout() {
    if (checkoutBusy) return;
    setCheckoutBusy(true);
    setCheckoutError("");
    try {
      const res = await fetchWithTimeout(
        "/api/sekolah/langganan/checkout",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ plan: selectedPlan }),
        },
        20_000,
      );
      const body = (await res.json().catch(() => null)) as {
        error?: string;
        orderId?: string;
        reference?: string | null;
        planLabel?: string;
        amount?: number;
        paymentUrl?: string | null;
        mode?: string;
        message?: string;
      } | null;
      if (!res.ok || !body?.orderId) {
        throw new Error(body?.error || "Gagal membuat tagihan pembayaran.");
      }
      const planInfo = getPlanBySlug(selectedPlan);
      setCheckoutResult({
        orderId: body.orderId,
        reference: body.reference ?? null,
        planLabel: body.planLabel || planInfo.name,
        amount: body.amount ?? planInfo.annualPrice,
        paymentUrl: body.paymentUrl ?? null,
        mode: body.mode || "duitku",
        message: body.message || "Tagihan berhasil dibuat.",
      });
      const safePaymentUrl = sanitizeHttpUrl(body.paymentUrl);
      if (safePaymentUrl) {
        window.open(safePaymentUrl, "_blank", "noopener,noreferrer");
      }
      await loadStatus();
    } catch (failure) {
      setCheckoutError(describeFetchError(failure, "Tagihan pembayaran belum dapat dibuat."));
    } finally {
      setCheckoutBusy(false);
    }
  }

  async function handleCancelInvoice(merchantOrderId: string) {
    if (cancelingOrderId) return;
    setCancelingOrderId(merchantOrderId);
    setError("");
    setActionNotice("");
    try {
      const res = await fetchWithTimeout(`/api/payment/invoices/${encodeURIComponent(merchantOrderId)}`, {
        method: "DELETE",
      });
      const body = (await res.json().catch(() => null)) as { error?: string; message?: string } | null;
      if (!res.ok) {
        throw new Error(body?.error || "Tagihan tidak dapat dibatalkan.");
      }
      setConfirmCancelOrderId(null);
      setCheckoutResult((prev) => (prev?.orderId === merchantOrderId ? null : prev));
      setActionNotice(body?.message || `Tagihan ${merchantOrderId} berhasil dibatalkan.`);
      await loadStatus();
    } catch (failure) {
      setError(describeFetchError(failure, "Gagal membatalkan tagihan."));
    } finally {
      setCancelingOrderId(null);
    }
  }

  function handleCopyAccountNumber(bank: BankAccountItem) {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(bank.accountNumber).then(() => {
        setCopiedBankId(bank.id);
        window.setTimeout(() => {
          setCopiedBankId((prev) => (prev === bank.id ? null : prev));
        }, 2000);
      });
    }
  }

  const normalizedBanks: BankAccountItem[] = (() => {
    const masterBanks = masterBilling?.data?.banks;
    if (masterBanks && masterBanks.length > 0) {
      return masterBanks.map((b, idx) => ({
        id: `master-bank-${idx}-${b.account_number}`,
        bankName: b.bank_name,
        accountNumber: b.account_number,
        accountHolder: b.account_holder,
        branch: b.branch || "Pusat",
        type: b.type || "Transfer Manual",
      }));
    }
    return data?.bankAccounts ?? [];
  })();

  const invoiceBanksList: InvoiceBankRecord[] = normalizedBanks.map((b) => ({
    bankName: b.bankName,
    accountNumber: b.accountNumber,
    accountHolder: b.accountHolder,
    branch: b.branch,
    type: b.type,
  }));

  function handleOpenMasterInvoice(selectedPayment?: InvoicePaymentRecord) {
    const mb = masterBilling?.data;
    if (!mb) return;
    const inv = mb.billing.invoices[0];
    const totalAmount = inv?.total_amount ?? mb.billing.total_amount;
    const paidAmount = inv?.paid_amount ?? mb.billing.paid_amount;
    const remainingAmount = inv?.remaining_amount ?? mb.billing.remaining_amount;
    const paymentStatus = inv?.payment_status ?? mb.billing.payment_status;

    setPreviewInvoice({
      orderId: inv?.number || selectedPayment?.reference || `INV-LMS-${mb.school.npsn || mb.school.subdomain}`,
      reference: selectedPayment?.reference || inv?.number || null,
      invoiceTitle: inv?.title || selectedPayment?.title || `Tagihan Langganan ${mb.school.package} — ${mb.school.name}`,
      planLabel: mb.school.package || currentPlanInfo?.name || "Paket Pro (12 Bulan)",
      amount: totalAmount,
      paidAmount,
      remainingAmount,
      paymentStatus,
      status: paymentStatus === "paid" ? "PAID" : paymentStatus === "partial" ? "DP" : "UNPAID",
      paymentMethod: selectedPayment?.method || mb.billing.payments[0]?.method || "Transfer Bank",
      provider: "master_admin",
      createdAt: inv?.issued_at || selectedPayment?.date || mb.generated_at,
      dueAt: inv?.due_at || mb.subscription.expires_at,
      paidAt: paymentStatus === "paid" ? (selectedPayment?.date || mb.billing.payments[0]?.date || null) : null,
      schoolName: mb.school.name || data?.sekolah.nama || "Lembaga Pendidikan",
      schoolNpsn: mb.school.npsn || data?.sekolah.npsn || null,
      schoolSlug: mb.school.subdomain || data?.sekolah.slug || null,
      expiresAt: mb.subscription.expires_at || data?.sekolah.expiresAt || null,
      banks: invoiceBanksList,
      payments: mb.billing.payments,
    });
  }

  function handleOpenInvoicePreview(order: {
    orderId: string;
    reference?: string | null;
    planLabel: string;
    amount: number;
    status?: string;
    paymentMethod?: string | null;
    provider?: string;
    createdAt?: string | null;
    paidAt?: string | null;
  }) {
    setPreviewInvoice({
      orderId: order.orderId,
      reference: order.reference ?? null,
      planLabel: order.planLabel,
      amount: order.amount,
      status: order.status || "PENDING",
      paymentMethod: order.paymentMethod ?? null,
      provider: order.provider || data?.paymentProvider || "duitku",
      createdAt: order.createdAt ?? new Date().toISOString(),
      paidAt: order.paidAt ?? null,
      schoolName: data?.sekolah.nama || "Lembaga Pendidikan",
      schoolNpsn: data?.sekolah.npsn ?? null,
      schoolSlug: data?.sekolah.slug ?? null,
      expiresAt: data?.sekolah.expiresAt ?? null,
      banks: invoiceBanksList,
    });
  }

  const currentPlanInfo = data ? getPlanBySlug(resolvePlanSlug(data.sekolah.plan)) : null;

  return (
    <div className="space-y-6">
      <section className="dashboard-glass space-y-6 rounded-2xl p-6">
        <DashboardHero
          eyebrow="TAGIHAN & LANGGANAN"
          title="Langganan & Pembayaran QRIS Dinamis"
          description="Pantau masa aktif layanan lembaga Anda, lakukan pembayaran penuh atau DP 50% menggunakan QRIS Dinamis ber-nominal pasti (semua M-Banking & E-Wallet) maupun transfer resmi, serta cetak invoice terpusat."
          badge={
            data?.qrisDynamicReady
              ? "QRIS Dinamis Resmi"
              : data?.paymentProvider === "duitku" && data.duitkuEnv === "production"
                ? "Duitku Production"
                : "Billing Lembaga"
          }
          action={
            <button
              type="button"
              disabled={loading}
              onClick={() => {
                void loadStatus();
                onRefreshPlan?.();
              }}
              className="dashboard-hero-action disabled:opacity-50"
            >
              <RefreshCw size={16} className={loading ? "animate-spin" : ""} aria-hidden="true" />
              Segarkan Status
            </button>
          }
        />

        {returnOrderId && (
          <div
            role="status"
            className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
              isDark
                ? "border-indigo-400/35 bg-indigo-500/15 text-indigo-100"
                : "border-indigo-200 bg-indigo-50 text-indigo-950"
            }`}
          >
            <span className="flex items-center gap-2 font-semibold">
              <CheckCircle2 size={15} className="shrink-0 text-emerald-500" />
              Kembali dari halaman pembayaran Duitku (Order: <code className="font-mono">{returnOrderId}</code>). Status paket akan terbarui otomatis setelah callback diterima.
            </span>
            <button
              type="button"
              onClick={() => {
                void loadStatus();
                onRefreshPlan?.();
              }}
              className="rounded-lg bg-indigo-600 px-3 py-1.5 font-bold text-white hover:bg-indigo-500"
            >
              Cek Pembaruan Paket
            </button>
          </div>
        )}

        {error && (
          <p role="alert" className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
            {error}
          </p>
        )}

        {!data && loading ? (
          <CardGridSkeleton count={3} columns={3} />
        ) : (
          data && (
            <div className="grid gap-4 md:grid-cols-3">
              <div
                className={`rounded-2xl border p-4 ${
                  isDark ? "border-white/10 bg-white/5" : "border-slate-200 bg-white/80"
                }`}
              >
                <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                  <span>Paket Aktif Lembaga</span>
                  <Sparkles size={16} className="text-indigo-500" />
                </div>
                <p className={`mt-2 text-lg font-black ${isDark ? "text-white" : "text-slate-900"}`}>
                  {currentPlanInfo?.name ?? data.sekolah.plan.toUpperCase()}
                </p>
                <p className={`mt-1 text-xs ${isDark ? "text-slate-300" : "text-slate-600"}`}>
                  Status:{" "}
                  {isTenantTrialStatus({
                    status: data.sekolah.status,
                    plan: data.sekolah.plan,
                    expiresAt: data.sekolah.expiresAt,
                  }) ? (
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${
                        isDark
                          ? "border-blue-400/45 bg-blue-500/20 text-blue-200"
                          : "border-blue-300 bg-blue-50 text-blue-700"
                      }`}
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-blue-500" />
                      TRIAL (Coba Gratis 14 Hari)
                    </span>
                  ) : (
                    <strong className={data.sekolah.status === "ACTIVE" ? "text-emerald-600" : "text-rose-600"}>
                      {data.sekolah.status}
                    </strong>
                  )}
                </p>
              </div>

              <div
                className={`rounded-2xl border p-4 ${
                  isDark ? "border-white/10 bg-white/5" : "border-slate-200 bg-white/80"
                }`}
              >
                <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                  <span>Masa Aktif Layanan</span>
                  <CalendarClock size={16} className="text-sky-500" />
                </div>
                <p className={`mt-2 text-lg font-black ${isDark ? "text-white" : "text-slate-900"}`}>
                  {data.sekolah.expiresAt ? dateFormat.format(new Date(data.sekolah.expiresAt)) : "Aktif Tanpa Batas"}
                </p>
                <p className={`mt-1 text-xs ${isDark ? "text-slate-300" : "text-slate-600"}`}>
                  {data.sekolah.daysRemaining !== null
                    ? `Sisa masa aktif: ${data.sekolah.daysRemaining} hari`
                    : "Perpanjangan tahunan (365 hari)"}
                </p>
              </div>

              <div
                className={`rounded-2xl border p-4 ${
                  isDark ? "border-white/10 bg-white/5" : "border-slate-200 bg-white/80"
                }`}
              >
                <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                  <span>Gateway Pembayaran</span>
                  <ShieldCheck size={16} className="text-emerald-500" />
                </div>
                <p className={`mt-2 text-lg font-black ${isDark ? "text-white" : "text-slate-900"}`}>
                  {data.paymentProvider === "duitku"
                    ? "Duitku Aktif"
                    : data.paymentProvider === "midtrans"
                      ? "Midtrans Aktif"
                      : "Konfirmasi Manual"}
                </p>
                <p className={`mt-1 font-mono text-[11px] ${isDark ? "text-slate-300" : "text-slate-600"}`}>
                  {data.paymentProvider === "duitku"
                    ? `Merchant ${data.duitkuMerchantCode || "—"} · ${(data.duitkuEnv || "sandbox").toUpperCase()}`
                    : "QRIS / Virtual Account / Transfer"}
                </p>
              </div>
            </div>
          )
        )}
      </section>

      {masterBilling?.data && (
        <section className="dashboard-glass space-y-5 rounded-2xl p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-sky-600">
                TAGIHAN TERPUSAT · {masterBilling.source === "master_admin" ? "SINKRON RASYATECH MASTER ADMIN" : "DATA LOKAL (FALLBACK)"}
              </p>
              <h2 className={`mt-1 text-lg font-bold ${isDark ? "text-white" : "text-slate-900"}`}>
                Ringkasan Tagihan (DP / Lunas) &amp; Riwayat Pembayaran
              </h2>
              <p className={`mt-0.5 text-xs ${isDark ? "text-slate-300" : "text-slate-600"}`}>
                Paket: <strong>{masterBilling.data.school.package}</strong>
                {masterBilling.data.billing.invoices[0]?.number
                  ? ` · No. Invoice: ${masterBilling.data.billing.invoices[0].number}`
                  : ""}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(() => {
                const payStatus = masterBilling.data.billing.payment_status;
                if (payStatus === "paid") {
                  return (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1 text-xs font-extrabold text-emerald-800">
                      <span className="h-2 w-2 rounded-full bg-emerald-500" />
                      LUNAS
                    </span>
                  );
                }
                if (payStatus === "partial") {
                  return (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-extrabold text-amber-900">
                      <span className="h-2 w-2 rounded-full bg-amber-500" />
                      DP (PEMBAYARAN SEBAGIAN)
                    </span>
                  );
                }
                return (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-300 bg-rose-50 px-3 py-1 text-xs font-extrabold text-rose-800">
                    <span className="h-2 w-2 rounded-full bg-rose-500" />
                    BELUM BAYAR
                  </span>
                );
              })()}
              {(masterBilling.data.billing.paid_amount > 0 || masterBilling.data.billing.invoices.length > 0) && (
                <button
                  type="button"
                  onClick={() => handleOpenMasterInvoice()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-extrabold text-white shadow-sm transition hover:bg-sky-700"
                >
                  <Printer size={14} />
                  Cetak Invoice Resmi (PDF)
                </button>
              )}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div
              className={`rounded-2xl border p-4 ${
                isDark ? "border-white/10 bg-white/5" : "border-slate-200 bg-white/90"
              }`}
            >
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Total Tagihan</p>
              <p className={`mt-1.5 font-mono text-xl font-black ${isDark ? "text-white" : "text-slate-900"}`}>
                {formatRupiah(masterBilling.data.billing.total_amount)}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {masterBilling.data.billing.invoices[0]?.due_at
                  ? `Jatuh tempo: ${dateFormat.format(new Date(masterBilling.data.billing.invoices[0].due_at))}`
                  : "Lisensi tahunan (12 bulan)"}
              </p>
            </div>

            <div
              className={`rounded-2xl border p-4 ${
                isDark ? "border-emerald-400/25 bg-emerald-500/10" : "border-emerald-200 bg-emerald-50/60"
              }`}
            >
              <p className={`text-[11px] font-bold uppercase tracking-wider ${isDark ? "text-emerald-300" : "text-emerald-800"}`}>
                Total Terbayar / DP
              </p>
              <p className={`mt-1.5 font-mono text-xl font-black ${isDark ? "text-emerald-200" : "text-emerald-800"}`}>
                {formatRupiah(masterBilling.data.billing.paid_amount)}
              </p>
              <p className={`mt-0.5 text-[11px] ${isDark ? "text-emerald-200/80" : "text-emerald-700"}`}>
                {masterBilling.data.billing.payments.length} pembayaran tercatat
              </p>
            </div>

            <div
              className={`rounded-2xl border p-4 ${
                masterBilling.data.billing.remaining_amount > 0
                  ? isDark
                    ? "border-amber-400/30 bg-amber-500/10"
                    : "border-amber-200 bg-amber-50/70"
                  : isDark
                    ? "border-white/10 bg-white/5"
                    : "border-slate-200 bg-slate-50/70"
              }`}
            >
              <p
                className={`text-[11px] font-bold uppercase tracking-wider ${
                  masterBilling.data.billing.remaining_amount > 0
                    ? isDark
                      ? "text-amber-200"
                      : "text-amber-900"
                    : "text-slate-500"
                }`}
              >
                Sisa Tagihan
              </p>
              <p
                className={`mt-1.5 font-mono text-xl font-black ${
                  masterBilling.data.billing.remaining_amount > 0
                    ? isDark
                      ? "text-amber-200"
                      : "text-amber-900"
                    : isDark
                      ? "text-slate-300"
                      : "text-slate-500"
                }`}
              >
                {formatRupiah(masterBilling.data.billing.remaining_amount)}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {masterBilling.data.billing.remaining_amount > 0
                  ? "Segera lunasi sebelum masa aktif berakhir"
                  : "Tidak ada sisa kekurangan tagihan"}
              </p>
            </div>
          </div>

          {masterBilling.data.billing.payments.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] border-collapse text-left text-xs">
                <thead>
                  <tr
                    className={`border-b text-[11px] uppercase tracking-wider ${
                      isDark ? "border-white/10 text-slate-400" : "border-slate-200 text-slate-500"
                    }`}
                  >
                    <th className="py-2.5 pr-4">Tanggal</th>
                    <th className="py-2.5 pr-4">Keterangan &amp; Referensi</th>
                    <th className="py-2.5 pr-4">Metode</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5 pr-4 text-right">Nominal</th>
                    <th className="py-2.5 text-right">Invoice</th>
                  </tr>
                </thead>
                <tbody className={`divide-y ${isDark ? "divide-white/10 text-slate-200" : "divide-slate-200 text-slate-800"}`}>
                  {masterBilling.data.billing.payments.map((pay) => {
                    const isLunasRow = pay.status.toUpperCase() === "LUNAS";
                    return (
                      <tr key={pay.id}>
                        <td className="py-2.5 pr-4 whitespace-nowrap">
                          {dateFormat.format(new Date(pay.date))}
                        </td>
                        <td className="py-2.5 pr-4">
                          <p className="font-semibold">{pay.title}</p>
                          <p className={`font-mono text-[11px] ${isDark ? "text-slate-400" : "text-slate-500"}`}>
                            Ref: {pay.reference || "-"}
                          </p>
                        </td>
                        <td className="py-2.5 pr-4">{pay.method}</td>
                        <td className="py-2.5 pr-4">
                          <span
                            className={`inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${
                              isLunasRow
                                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                                : "border-amber-200 bg-amber-50 text-amber-900"
                            }`}
                          >
                            {pay.status}
                          </span>
                        </td>
                        <td className="py-2.5 pr-4 text-right font-mono font-bold">
                          {formatRupiah(pay.amount)}
                        </td>
                        <td className="py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => handleOpenMasterInvoice(pay)}
                            className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold ${
                              isDark
                                ? "border-white/15 bg-white/5 text-slate-200 hover:bg-white/10"
                                : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                            }`}
                          >
                            <Printer size={12} />
                            Cetak
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <section className="dashboard-glass space-y-5 rounded-2xl p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-600">
              AKTIVASI &amp; PERPANJANGAN PAKET
            </p>
            <h2 className={`mt-1 text-lg font-bold ${isDark ? "text-white" : "text-slate-900"}`}>
              Pilih Paket Tahunan (12 Bulan)
            </h2>
            <p className={`mt-1 text-xs ${isDark ? "text-slate-300" : "text-slate-600"}`}>
              Pembayaran melalui Duitku mendukung QRIS, Virtual Account bank nasional, dan E-Wallet dengan pembaruan paket otomatis.
            </p>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {SUBSCRIPTION_PLANS.map((plan) => {
            const selected = selectedPlan === plan.slug;
            const isCurrent = data ? resolvePlanSlug(data.sekolah.plan) === plan.slug : false;
            return (
              <button
                key={plan.slug}
                type="button"
                onClick={() => {
                  setSelectedPlan(plan.slug);
                  setCheckoutError("");
                }}
                className={`flex flex-col rounded-2xl border p-4 text-left transition ${
                  selected
                    ? isDark
                      ? "border-indigo-400 bg-indigo-500/20 ring-2 ring-indigo-400/30"
                      : "border-indigo-600 bg-indigo-50/70 ring-2 ring-indigo-500/20"
                    : isDark
                      ? "border-white/10 bg-white/5 hover:border-indigo-400/50"
                      : "border-slate-200 bg-white hover:border-indigo-300"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-sm font-extrabold ${isDark ? "text-white" : "text-slate-900"}`}>
                    {plan.name}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {isCurrent && (
                      <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                        Aktif
                      </span>
                    )}
                    {selected && <Check size={16} className="text-indigo-500" />}
                  </div>
                </div>
                <p className={`mt-2 text-xl font-black ${isDark ? "text-indigo-200" : "text-indigo-800"}`}>
                  {plan.annualPriceLabel}
                </p>
                <p className={`text-[11px] ${isDark ? "text-slate-300" : "text-slate-500"}`}>
                  {plan.price} {plan.period} · {plan.badge}
                </p>
                <ul className="mt-3 space-y-1.5">
                  {plan.features.map((feat) => (
                    <li
                      key={feat}
                      className={`flex items-start gap-2 text-xs ${isDark ? "text-slate-200" : "text-slate-700"}`}
                    >
                      <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-emerald-500" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </button>
            );
          })}
        </div>

        {checkoutError && (
          <p role="alert" className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
            {checkoutError}
          </p>
        )}

        {qrisResult && (
          <div
            role="status"
            className={`rounded-2xl border p-5 ${
              isDark
                ? "border-teal-400/35 bg-slate-900/80 text-slate-100"
                : "border-teal-200 bg-gradient-to-br from-teal-50/80 via-white to-sky-50/60 text-slate-900"
            }`}
          >
            <div className="flex flex-col gap-5 md:flex-row md:items-center">
              <div className="flex flex-col items-center rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
                <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-slate-800">
                  <QrCode size={14} className="text-teal-600" />
                  QRIS Dinamis Resmi
                </div>
                <img
                  src={qrisResult.qrDataUrl}
                  alt={`QRIS Dinamis ${qrisResult.orderId}`}
                  className="h-52 w-52 rounded-lg object-contain"
                />
                <p className="mt-1.5 text-center text-[10px] font-bold text-slate-600">
                  {qrisResult.merchantName}
                </p>
                {qrisResult.nmid && (
                  <p className="font-mono text-[10px] text-slate-500">NMID: {qrisResult.nmid}</p>
                )}
              </div>

              <div className="min-w-0 flex-1 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex rounded-full border border-teal-300 bg-teal-100 px-2.5 py-0.5 text-[10px] font-extrabold text-teal-900">
                    {qrisResult.paymentType === "DP" ? "QRIS DINAMIS · DP" : "QRIS DINAMIS · LUNAS PENUH"}
                  </span>
                  <span className={`text-[11px] ${isDark ? "text-slate-300" : "text-slate-600"}`}>
                    Nominal otomatis terisi saat dipindai (BRImo, Livin&apos;, BCA, BSI, GoPay, DANA, OVO, ShopeePay)
                  </span>
                </div>

                <div>
                  <p className={`text-[11px] font-bold uppercase tracking-wider ${isDark ? "text-slate-400" : "text-slate-500"}`}>
                    Nominal Pasti Pembayaran
                  </p>
                  <p className={`font-mono text-2xl font-black ${isDark ? "text-teal-300" : "text-teal-800"}`}>
                    {formatRupiah(qrisResult.amount)}
                  </p>
                  <p className={`text-xs font-semibold ${isDark ? "text-slate-200" : "text-slate-700"}`}>
                    {qrisResult.planLabel}
                  </p>
                </div>

                <div
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 ${
                    isDark ? "border-white/10 bg-white/5" : "border-slate-200 bg-white"
                  }`}
                >
                  <div className="min-w-0">
                    <span className="block text-[10px] font-bold uppercase text-slate-500">Order ID / Referensi</span>
                    <span className="font-mono text-xs font-extrabold">{qrisResult.orderId}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
                        void navigator.clipboard.writeText(qrisResult.orderId).then(() => {
                          setCopiedRef(true);
                          window.setTimeout(() => setCopiedRef(false), 2000);
                        });
                      }
                    }}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                  >
                    {copiedRef ? <Check size={12} /> : <Copy size={12} />}
                    {copiedRef ? "Tersalin" : "Salin"}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <a
                    href={qrisResult.qrDataUrl}
                    download={`QRIS-${qrisResult.orderId}.png`}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-800 hover:bg-slate-50"
                  >
                    <Download size={14} />
                    Unduh QRIS (.png)
                  </a>
                  <a
                    href={buildAdminWhatsappUrl(
                      `Halo Admin SIPUT PKBM, saya dari ${data?.sekolah.nama || "PKBM"} sudah melakukan pembayaran QRIS Dinamis (${qrisResult.planLabel}) sebesar ${formatRupiah(qrisResult.amount)} dengan Referensi ${qrisResult.orderId}. Mohon verifikasi aktivasi paket.`,
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-emerald-700"
                  >
                    Konfirmasi Bukti Bayar via WA <ExternalLink size={13} />
                  </a>
                  <button
                    type="button"
                    onClick={() => setQrisResult(null)}
                    className="cursor-pointer rounded-xl px-3 py-2 text-xs font-bold text-slate-500 hover:bg-slate-100 hover:text-slate-700"
                  >
                    Tutup QRIS
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {checkoutResult && (
          <div
            role="status"
            className={`space-y-2.5 rounded-xl border p-4 text-xs ${
              isDark
                ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-100"
                : "border-emerald-200 bg-emerald-50 text-emerald-950"
            }`}
          >
            <p className="font-bold">{checkoutResult.message}</p>
            <p className="font-mono text-[11px]">
              Order ID: <strong>{checkoutResult.orderId}</strong> · {formatRupiah(checkoutResult.amount)}
              {checkoutResult.reference ? ` · Ref Duitku: ${checkoutResult.reference}` : ""}
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {sanitizeHttpUrl(checkoutResult.paymentUrl) && (
                <a
                  href={sanitizeHttpUrl(checkoutResult.paymentUrl)!}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 font-bold text-white hover:bg-emerald-500"
                >
                  Buka Halaman Pembayaran Duitku <ExternalLink size={14} />
                </a>
              )}
              <span className="text-[11px] opacity-85">
                Kwitansi &amp; Invoice Resmi akan otomatis tersedia setelah pembayaran berstatus <strong>LUNAS</strong>.
              </span>
            </div>
          </div>
        )}

        {normalizedBanks.length > 0 && (
          <div
            className={`space-y-3 rounded-2xl border p-4 ${
              isDark ? "border-sky-400/30 bg-sky-500/10" : "border-sky-200 bg-sky-50/60"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Landmark size={16} className={isDark ? "text-sky-300" : "text-sky-700"} />
                <p className={`text-xs font-extrabold uppercase tracking-wider ${isDark ? "text-sky-200" : "text-sky-900"}`}>
                  Rekening Tujuan Pembayaran Resmi (Transfer Bank / Manual)
                </p>
              </div>
              <span className={`text-[11px] ${isDark ? "text-slate-300" : "text-slate-600"}`}>
                Setelah transfer, kirim bukti bayar ke Admin ({ADMIN_WA_DISPLAY}) untuk aktivasi.
              </span>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {normalizedBanks.map((bank) => (
                <div
                  key={bank.id}
                  className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 ${
                    isDark ? "border-white/10 bg-slate-900/50" : "border-sky-200/80 bg-white"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`text-xs font-extrabold ${isDark ? "text-white" : "text-slate-900"}`}>
                        {bank.bankName}
                      </span>
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                          isDark ? "bg-sky-500/20 text-sky-200" : "bg-sky-100 text-sky-800"
                        }`}
                      >
                        {bank.type}
                      </span>
                    </div>
                    <p className={`mt-1 font-mono text-sm font-black tracking-wide ${isDark ? "text-sky-200" : "text-sky-800"}`}>
                      {bank.accountNumber}
                    </p>
                    <p className={`mt-0.5 text-[11px] ${isDark ? "text-slate-300" : "text-slate-600"}`}>
                      a.n. <strong className={isDark ? "text-white" : "text-slate-900"}>{bank.accountHolder}</strong>
                      {bank.branch ? ` · ${bank.branch}` : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyAccountNumber(bank)}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition ${
                      copiedBankId === bank.id
                        ? "border-emerald-400 bg-emerald-50 text-emerald-800"
                        : isDark
                          ? "border-white/15 bg-white/5 text-slate-200 hover:bg-white/10"
                          : "border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    {copiedBankId === bank.id ? <Check size={12} /> : <Copy size={12} />}
                    {copiedBankId === bank.id ? "Tersalin" : "Salin"}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/60 pt-4">
          <p className={`text-xs ${isDark ? "text-slate-300" : "text-slate-600"}`}>
            Paket terpilih: <strong>{getPlanBySlug(selectedPlan).name}</strong> (
            <strong>{getPlanBySlug(selectedPlan).annualPriceLabel}</strong>)
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={buildAdminWhatsappUrl(
                `Halo Admin SIPUT PKBM, saya dari ${data?.sekolah.nama || "PKBM"} ingin info lebih lanjut / pemesanan ${getPlanBySlug(selectedPlan).name} (${getPlanBySlug(selectedPlan).annualPriceLabel}).`,
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-xs font-extrabold text-emerald-900 hover:bg-emerald-100"
            >
              Hubungi Admin ({ADMIN_WA_DISPLAY})
            </a>
            <button
              type="button"
              disabled={qrisBusy}
              onClick={() => void handleGenerateDynamicQris({ paymentType: "FULL" })}
              className="master-primary inline-flex cursor-pointer items-center gap-2 px-5 py-2.5 text-xs font-extrabold shadow-sm disabled:opacity-50"
            >
              {qrisBusy ? <Loader2 size={15} className="animate-spin" /> : <QrCode size={15} />}
              {qrisBusy ? "Menyiapkan QRIS..." : "Bayar via QRIS Dinamis"}
            </button>
            <button
              type="button"
              disabled={qrisBusy}
              onClick={() => void handleGenerateDynamicQris({ paymentType: "DP" })}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-extrabold transition disabled:opacity-50 ${
                isDark
                  ? "border-teal-400/40 bg-teal-500/15 text-teal-200 hover:bg-teal-500/25"
                  : "border-teal-300 bg-teal-50 text-teal-900 hover:bg-teal-100"
              }`}
            >
              <QrCode size={14} />
              DP 50% QRIS
            </button>
            {data?.paymentProvider === "duitku" && data.duitkuEnv === "production" && (
              <button
                type="button"
                disabled={checkoutBusy}
                onClick={() => void handleCheckout()}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-bold transition disabled:opacity-50 ${
                  isDark
                    ? "border-white/15 bg-white/5 text-slate-200 hover:bg-white/10"
                    : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                {checkoutBusy ? <Loader2 size={14} className="animate-spin" /> : <CreditCard size={14} />}
                {checkoutBusy ? "Memproses..." : "Opsi VA / Duitku"}
              </button>
            )}
          </div>
        </div>
      </section>

      <section className="dashboard-glass space-y-4 rounded-2xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-600">
              RIWAYAT TRANSAKSI
            </p>
            <h2 className={`mt-1 text-lg font-bold ${isDark ? "text-white" : "text-slate-900"}`}>
              Riwayat Tagihan &amp; Pembayaran
            </h2>
          </div>
          <span className={`inline-flex items-center gap-1.5 text-xs ${isDark ? "text-slate-300" : "text-slate-500"}`}>
            <WalletCards size={14} />
            10 transaksi terbaru
          </span>
        </div>

        {actionNotice && (
          <p
            role="status"
            className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-semibold ${
              isDark
                ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-100"
                : "border-emerald-200 bg-emerald-50 text-emerald-900"
            }`}
          >
            <CheckCircle2 size={15} className="shrink-0 text-emerald-500" />
            <span>{actionNotice}</span>
          </p>
        )}

        {loading && !data ? (
          <TableSkeleton rows={4} columns={5} />
        ) : !data || data.riwayatPembayaran.length === 0 ? (
          <div
            className={`rounded-xl border border-dashed p-6 text-center text-xs ${
              isDark ? "border-white/15 text-slate-400" : "border-slate-300 text-slate-500"
            }`}
          >
            <Clock size={20} className="mx-auto mb-2 opacity-60" />
            Belum ada riwayat tagihan langganan untuk lembaga ini.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-left text-xs">
              <thead>
                <tr
                  className={`border-b text-[11px] uppercase tracking-wider ${
                    isDark ? "border-white/10 text-slate-400" : "border-slate-200 text-slate-500"
                  }`}
                >
                  <th className="py-2.5 pr-4">Order ID &amp; Referensi</th>
                  <th className="py-2.5 pr-4">Paket</th>
                  <th className="py-2.5 pr-4">Nominal</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 pr-4">Tanggal</th>
                  <th className="py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${isDark ? "divide-white/10 text-slate-200" : "divide-slate-200 text-slate-800"}`}>
                {data.riwayatPembayaran.map((item) => {
                  const badge = statusBadgeMeta(item.status, isDark);
                  const normalizedItemStatus = item.status.trim().toUpperCase();
                  const isPending =
                    normalizedItemStatus === "PENDING" ||
                    normalizedItemStatus === "MENUNGGU BAYAR" ||
                    normalizedItemStatus === "MENUNGGU_BAYAR";
                  const isPaid = normalizedItemStatus === "PAID" || normalizedItemStatus === "LUNAS";
                  const safeItemPaymentUrl = sanitizeHttpUrl(item.paymentUrl);
                  return (
                    <tr key={item.id}>
                      <td className="py-3 pr-4">
                        <p className="font-mono font-semibold">{item.merchantOrderId}</p>
                        <p className={`mt-0.5 font-mono text-[11px] ${isDark ? "text-slate-400" : "text-slate-500"}`}>
                          {item.provider} ({item.environment.toUpperCase()})
                          {item.reference ? ` · Ref ${item.reference}` : ""}
                        </p>
                      </td>
                      <td className="py-3 pr-4">
                        <p className="font-semibold">{item.planLabel}</p>
                        {item.paymentMethod && (
                          <p className={`text-[11px] ${isDark ? "text-slate-400" : "text-slate-500"}`}>
                            Metode: {item.paymentMethod}
                          </p>
                        )}
                      </td>
                      <td className="py-3 pr-4 font-bold">{formatRupiah(item.amount)}</td>
                      <td className="py-3 pr-4">
                        <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${badge.className}`}>
                          {badge.label}
                        </span>
                      </td>
                      <td className={`py-3 pr-4 text-[11px] ${isDark ? "text-slate-300" : "text-slate-600"}`}>
                        <p>{dateTimeFormat.format(new Date(item.createdAt))}</p>
                        {item.paidAt && (
                          <p className="text-emerald-600">Lunas: {dateTimeFormat.format(new Date(item.paidAt))}</p>
                        )}
                      </td>
                      <td className="py-3 text-right">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          {isPending && (
                            <button
                              type="button"
                              disabled={qrisBusy}
                              onClick={() =>
                                void handleGenerateDynamicQris({
                                  orderId: item.merchantOrderId,
                                  plan: item.plan,
                                  amount: item.amount,
                                })
                              }
                              className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-teal-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-teal-700 disabled:opacity-50"
                            >
                              <QrCode size={12} />
                              Scan QRIS
                            </button>
                          )}
                          {isPending &&
                            safeItemPaymentUrl &&
                            item.provider.toUpperCase() === "DUITKU" &&
                            item.environment.toLowerCase() === "production" && (
                              <a
                                href={safeItemPaymentUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold ${
                                  isDark
                                    ? "border-white/15 bg-white/5 text-slate-200 hover:bg-white/10"
                                    : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                                }`}
                              >
                                Duitku <ExternalLink size={12} />
                              </a>
                            )}
                          {isPending &&
                            (confirmCancelOrderId === item.merchantOrderId ? (
                              <span
                                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] ${
                                  isDark
                                    ? "border-rose-400/40 bg-rose-500/20 text-rose-100"
                                    : "border-rose-300 bg-rose-50 text-rose-900"
                                }`}
                              >
                                <span className="font-semibold">Batalkan?</span>
                                <button
                                  type="button"
                                  disabled={cancelingOrderId === item.merchantOrderId}
                                  onClick={() => void handleCancelInvoice(item.merchantOrderId)}
                                  className="rounded bg-rose-600 px-2 py-0.5 font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                                >
                                  {cancelingOrderId === item.merchantOrderId ? "Menghapus..." : "Ya, Hapus"}
                                </button>
                                <button
                                  type="button"
                                  disabled={cancelingOrderId === item.merchantOrderId}
                                  onClick={() => setConfirmCancelOrderId(null)}
                                  className={`rounded border px-2 py-0.5 font-semibold ${
                                    isDark
                                      ? "border-white/20 bg-white/10 text-slate-100 hover:bg-white/20"
                                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                                  }`}
                                >
                                  Tidak
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={Boolean(cancelingOrderId)}
                                onClick={() => setConfirmCancelOrderId(item.merchantOrderId)}
                                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition disabled:opacity-50 ${
                                  isDark
                                    ? "border-rose-400/35 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25"
                                    : "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                                }`}
                              >
                                <Trash2 size={12} />
                                Batalkan
                              </button>
                            ))}
                          {isPaid && (
                            <button
                              type="button"
                              onClick={() =>
                                handleOpenInvoicePreview({
                                  orderId: item.merchantOrderId,
                                  reference: item.reference,
                                  planLabel: item.planLabel,
                                  amount: item.amount,
                                  status: item.status,
                                  paymentMethod: item.paymentMethod,
                                  provider: item.provider,
                                  createdAt: item.createdAt,
                                  paidAt: item.paidAt,
                                })
                              }
                              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold ${
                                isDark
                                  ? "border-white/15 bg-white/5 text-slate-200 hover:bg-white/10"
                                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                              }`}
                            >
                              <Printer size={12} />
                              Invoice
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <SubscriptionInvoiceModal
        invoice={previewInvoice}
        onClose={() => setPreviewInvoice(null)}
      />
    </div>
  );
}
