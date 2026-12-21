import { useState } from "react";
import { Check, CreditCard, ExternalLink, Loader2, MessageCircle } from "lucide-react";
import { SchoolModal } from "./SchoolModal";
import { ADMIN_WA_DISPLAY, ADMIN_WA_NUMBER, SUBSCRIPTION_PLANS, type PlanSlug } from "./subscriptionPlans";
import { describeFetchError, fetchWithTimeout } from "./fetchWithTimeout";
import type { PlanTier } from "../utils/planAccess";

const SALES_WA = (import.meta.env.VITE_SALES_WA as string | undefined)?.replace(/[^0-9]/g, "") || ADMIN_WA_NUMBER;

export function UpgradePlanModal({
  feature,
  required,
  school,
  onClose,
}: {
  feature: string;
  required: PlanTier;
  school: string;
  onClose: () => void;
}) {
  const [selectedPlan, setSelectedPlan] = useState<PlanSlug>(required === "pro" ? "pro" : "reguler");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [checkoutInfo, setCheckoutInfo] = useState<{
    orderId: string;
    planLabel: string;
    amount: number;
    paymentUrl: string | null;
    message: string;
  } | null>(null);

  const activePlan = SUBSCRIPTION_PLANS.find((p) => p.slug === selectedPlan) ?? SUBSCRIPTION_PLANS[2];
  const waMessage = checkoutInfo
    ? `Halo, saya dari ${school}. Saya ingin konfirmasi pembayaran ${checkoutInfo.planLabel} (Order ID: ${checkoutInfo.orderId}, nominal Rp ${checkoutInfo.amount.toLocaleString("id-ID")}).`
    : `Halo, saya dari ${school}. Saya tertarik mengaktifkan ${activePlan.name} (${activePlan.annualPriceLabel}) untuk fitur ${feature}.`;

  async function handleCheckout() {
    if (busy) return;
    setBusy(true);
    setError("");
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
        planLabel?: string;
        amount?: number;
        paymentUrl?: string | null;
        message?: string;
      } | null;
      if (!res.ok || !body?.orderId) {
        throw new Error(body?.error || "Checkout langganan belum dapat dibuat.");
      }
      setCheckoutInfo({
        orderId: body.orderId,
        planLabel: body.planLabel || activePlan.name,
        amount: body.amount ?? activePlan.annualPrice,
        paymentUrl: body.paymentUrl ?? null,
        message: body.message || "Tagihan berhasil dibuat.",
      });
      if (body.paymentUrl) {
        window.open(body.paymentUrl, "_blank", "noopener,noreferrer");
      }
    } catch (failure) {
      setError(describeFetchError(failure, "Checkout otomatis belum tersedia. Gunakan konfirmasi WhatsApp di bawah."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SchoolModal title="Aktivasi / Upgrade Langganan" onClose={onClose}>
      <div className="space-y-4 text-sm">
        <p className="text-xs leading-5 text-slate-600">
          Fitur <strong>{feature}</strong> tersedia mulai paket <strong>{required.toUpperCase()}</strong>. Pilih paket tahunan di bawah untuk pembayaran instan QRIS / Virtual Account atau konfirmasi WhatsApp.
        </p>

        <div className="grid gap-2.5 sm:grid-cols-3">
          {SUBSCRIPTION_PLANS.map((plan) => {
            const active = selectedPlan === plan.slug;
            return (
              <button
                key={plan.slug}
                type="button"
                onClick={() => {
                  setSelectedPlan(plan.slug);
                  setCheckoutInfo(null);
                }}
                className={`rounded-xl border p-3 text-left transition ${
                  active
                    ? "border-indigo-600 bg-indigo-50 ring-2 ring-indigo-500/25"
                    : "border-slate-200 bg-white hover:border-indigo-300"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-extrabold text-slate-900">{plan.name}</span>
                  {active && <Check size={14} className="text-indigo-600" />}
                </div>
                <p className="mt-1 text-sm font-black text-indigo-800">{plan.annualPriceLabel}</p>
                <p className="text-[11px] text-slate-500">{plan.price} {plan.period}</p>
              </button>
            );
          })}
        </div>

        {error && (
          <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
            {error}
          </p>
        )}

        {checkoutInfo && (
          <div role="status" className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-950">
            <p className="font-bold">{checkoutInfo.message}</p>
            <p className="font-mono text-[11px]">
              Order ID: <strong>{checkoutInfo.orderId}</strong> · Rp {checkoutInfo.amount.toLocaleString("id-ID")}
            </p>
            <div className="flex flex-wrap gap-2">
              {checkoutInfo.paymentUrl && (
                <a
                  href={checkoutInfo.paymentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 font-bold text-white hover:bg-emerald-500"
                >
                  Buka Halaman Pembayaran QRIS / VA <ExternalLink size={13} />
                </a>
              )}
            </div>
            <p className="text-[11px] leading-relaxed text-emerald-900">
              Invoice / Kwitansi resmi (DP maupun Pelunasan) diterbitkan langsung oleh Admin Rasyatech. Hubungi Admin via WhatsApp jika membutuhkan salinan invoice.
            </p>
          </div>
        )}

        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleCheckout()}
            className="master-primary inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold disabled:opacity-50"
          >
            {busy ? <Loader2 size={14} className="animate-spin" /> : <CreditCard size={14} />}
            {busy ? "Membuat Tagihan..." : "Bayar QRIS / Virtual Account"}
          </button>
          <a
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs font-extrabold text-emerald-900 hover:bg-emerald-100"
            href={`https://wa.me/${SALES_WA}?text=${encodeURIComponent(waMessage)}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <MessageCircle size={14} />
            Hubungi Admin ({ADMIN_WA_DISPLAY})
          </a>
        </div>
      </div>
    </SchoolModal>
  );
}
