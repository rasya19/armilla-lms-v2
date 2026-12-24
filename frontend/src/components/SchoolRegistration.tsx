import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Check, Loader2, Lock, Sparkles, Tag, X } from "lucide-react";
import { BrandLogo } from "./BrandLogo";
import { getPlanBySlug, resolvePlanSlug, SUBSCRIPTION_PLANS, type PlanSlug } from "./subscriptionPlans";
import { describeFetchError, fetchWithTimeout } from "./fetchWithTimeout";
import { TrialSignupModal } from "./TrialSignupModal";
import {
  EMPTY_REGION_SELECTION,
  formatRegionSummary,
  RegionCascadeSelect,
  type RegionSelection,
} from "./RegionCascadeSelect";

const inputClass = "mt-2 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-[#142137]";

type AppliedPromo = {
  code: string;
  type: "DISCOUNT_MONTHS" | "AFFILIATE";
  label: string;
  partnerName: string | null;
  discountMonths: number;
  baseAmount: number;
  discountAmount: number;
  finalAmount: number;
  affiliateAmount: number;
  summaryNote: string;
};

function formatRupiah(amount: number): string {
  return `Rp ${Math.round(amount).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
}

export function SchoolRegistration() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryIsTrial = searchParams.get("mode") === "trial";
  const queryPlan = searchParams.get("paket");
  const initialSlug: PlanSlug = queryPlan ? resolvePlanSlug(queryPlan) : "basic";

  const [trialModalOpen, setTrialModalOpen] = useState(queryIsTrial);
  const [selectedSlug, setSelectedSlug] = useState<PlanSlug>(initialSlug);
  const [form, setForm] = useState({
    namaSekolah: "",
    npsn: "",
    namaKontak: "",
    emailKontak: "",
    teleponKontak: "",
  });
  const [region, setRegion] = useState<RegionSelection>(EMPTY_REGION_SELECTION);
  const [promoInput, setPromoInput] = useState("");
  const [appliedPromo, setAppliedPromo] = useState<AppliedPromo | null>(null);
  const [promoBusy, setPromoBusy] = useState(false);
  const [promoError, setPromoError] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    setTrialModalOpen(searchParams.get("mode") === "trial");
    if (queryPlan) {
      setSelectedSlug(resolvePlanSlug(queryPlan));
    }
  }, [searchParams, queryPlan]);

  const activePlan = getPlanBySlug(selectedSlug);

  async function applyPromoCode(rawCode?: string, paketValue?: string) {
    const code = (rawCode ?? promoInput).trim().toUpperCase().replace(/\s+/g, "");
    if (!code) {
      setPromoError("Masukkan kode promo terlebih dahulu.");
      return;
    }
    setPromoBusy(true);
    setPromoError("");
    try {
      const qs = new URLSearchParams({
        code,
        paket: paketValue ?? activePlan.planValue,
      });
      const res = await fetchWithTimeout(`/api/pendaftaran-sekolah/validasi-promo?${qs.toString()}`);
      const body = (await res.json().catch(() => null)) as
        | (AppliedPromo & { valid?: boolean; error?: string })
        | null;
      if (!res.ok || !body?.valid) {
        setAppliedPromo(null);
        setPromoError(body?.error || "Kode promo tidak valid atau sudah tidak berlaku.");
        return;
      }
      setAppliedPromo(body);
      setPromoInput(body.code);
    } catch (failure) {
      setPromoError(describeFetchError(failure, "Gagal memeriksa kode promo."));
    } finally {
      setPromoBusy(false);
    }
  }

  function clearPromoCode() {
    setAppliedPromo(null);
    setPromoInput("");
    setPromoError("");
  }

  function handleSelectPlan(slug: PlanSlug) {
    setSelectedSlug(slug);
    if (appliedPromo) {
      const nextPlan = getPlanBySlug(slug);
      void applyPromoCode(appliedPromo.code, nextPlan.planValue);
    }
  }

  function openTrialModal() {
    setError("");
    setTrialModalOpen(true);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set("mode", "trial");
    setSearchParams(nextParams, { replace: true });
  }

  function closeTrialModal() {
    setTrialModalOpen(false);
    if (searchParams.get("mode") === "trial") {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete("mode");
      setSearchParams(nextParams, { replace: true });
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetchWithTimeout("/api/pendaftaran-sekolah", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          namaSekolah: form.namaSekolah,
          npsn: form.npsn,
          wilayah: formatRegionSummary(region),
          provinceId: region.provinceId || null,
          provinceName: region.provinceName || null,
          regencyId: region.regencyId || null,
          regencyName: region.regencyName || null,
          districtId: region.districtId || null,
          districtName: region.districtName || null,
          namaKontak: form.namaKontak,
          emailKontak: form.emailKontak,
          teleponKontak: form.teleponKontak,
          paket: activePlan.planValue,
          nominalTahunan: appliedPromo ? appliedPromo.finalAmount : activePlan.annualPrice,
          ...(appliedPromo?.code
            ? { kodePromo: appliedPromo.code }
            : promoInput.trim()
              ? { kodePromo: promoInput.trim().toUpperCase().replace(/\s+/g, "") }
              : {}),
        }),
      });
      if (!response.ok) {
        let detail = "Pendaftaran belum dapat disimpan. Pastikan server berjalan dan coba lagi.";
        if (response.headers.get("content-type")?.includes("application/json")) {
          const data: unknown = await response.json();
          if (typeof data === "object" && data !== null && "error" in data && typeof data.error === "string") {
            detail = data.error;
            if ("code" in data && typeof data.code === "string" && /^(?:REGISTRATION|MASTER_ADMIN_REGISTRATION)_[A-Z_]+$/.test(data.code)) detail += ` (${data.code})`;
            if ("reference" in data && typeof data.reference === "string" && /^[a-f0-9-]{36}$/.test(data.reference)) detail += ` Referensi: ${data.reference}`;
          }
        }
        throw new Error(detail);
      }
      const finalPriceLabel = appliedPromo
        ? `${formatRupiah(appliedPromo.finalAmount)} / tahun (Kode Promo: ${appliedPromo.code})`
        : activePlan.annualPriceLabel;
      setMessage(`Pendaftaran untuk ${activePlan.name} (${finalPriceLabel}) terkirim ke Rasyatech Admin dan menunggu verifikasi. Akun LMS dibuat setelah disetujui.`);
      setForm({
        namaSekolah: "",
        npsn: "",
        namaKontak: "",
        emailKontak: "",
        teleponKontak: "",
      });
      setRegion(EMPTY_REGION_SELECTION);
      clearPromoCode();
    } catch (failure) {
      setError(describeFetchError(failure, "Pendaftaran belum dapat disimpan."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="glass-shell glass-area min-h-screen px-5 py-12">
      <div className="glass-panel mx-auto max-w-2xl rounded-3xl p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <BrandLogo alt="Logo SIPUT PKBM" className="h-11 w-11 rounded-xl" />
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-[#80643a]">SIPUT PKBM · Rasyatech Digital Zenith</p>
              <h1 className="mt-0.5 text-2xl font-bold sm:text-3xl">Pendaftaran sekolah</h1>
            </div>
          </div>
          <button
            type="button"
            onClick={openTrialModal}
            className="inline-flex items-center gap-2 rounded-xl bg-sky-700 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-sky-800 sm:text-sm"
          >
            <Sparkles size={15} aria-hidden="true" />
            Coba Gratis 7 Hari
          </button>
        </div>

        <p className="mt-4 text-sm leading-6 text-slate-600">
          Pendaftaran langganan tahunan diteruskan ke Rasyatech Admin beserta paket pilihan Anda. Ingin mencoba dulu? Klik <strong>Coba Gratis 7 Hari</strong> untuk aktivasi instan fitur Paket Pro.
        </p>

        {message ? (
          <div role="status" className="mt-6 rounded-xl bg-[#f8f6ef] p-5 text-sm leading-6">{message}</div>
        ) : (
          <form onSubmit={submit} className="mt-6 space-y-5">
            <fieldset className="space-y-3">
              <legend className="text-sm font-semibold text-[#142137]">
                Paket Langganan
              </legend>
              <div className="grid gap-3 sm:grid-cols-3">
                {SUBSCRIPTION_PLANS.map((plan) => {
                  const checked = selectedSlug === plan.slug;
                  return (
                    <label
                      key={plan.slug}
                      className={`relative flex cursor-pointer flex-col justify-between rounded-2xl border p-4 transition ${
                        checked
                          ? "border-indigo-600 bg-indigo-50/90 ring-2 ring-indigo-600/30"
                          : "border-slate-300 bg-white/85 hover:border-indigo-400"
                      }`}
                    >
                      <input
                        type="radio"
                        name="paket"
                        value={plan.planValue}
                        checked={checked}
                        onChange={() => handleSelectPlan(plan.slug)}
                        className="sr-only"
                      />
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-[#142137]">{plan.name}</span>
                          {checked && (
                            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 text-white">
                              <Check size={12} />
                            </span>
                          )}
                        </div>
                        <p className="mt-2 text-base font-extrabold text-indigo-800">
                          {plan.annualPriceLabel}
                        </p>
                        <p className="mt-1 text-xs font-medium text-slate-600">
                          {plan.price} {plan.period}
                        </p>
                        <span className="mt-2 inline-block rounded-full bg-indigo-100 px-2.5 py-0.5 text-[10px] font-bold text-indigo-900">
                          {plan.popular ? "Populer • Hemat 1 Bulan" : plan.badge}
                        </span>
                      </div>
                    </label>
                  );
                })}
              </div>
              <p className="text-xs text-slate-600">
                Terpilih:{" "}
                <span className="font-semibold text-[#142137]">
                  {activePlan.name} —{" "}
                  {appliedPromo && appliedPromo.discountAmount > 0 ? (
                    <>
                      <span className="line-through text-slate-400 mr-1.5">{activePlan.annualPriceLabel}</span>
                      <span className="text-emerald-700 font-extrabold">
                        {formatRupiah(appliedPromo.finalAmount)} / tahun
                      </span>
                    </>
                  ) : (
                    activePlan.annualPriceLabel
                  )}
                </span>{" "}
                ({appliedPromo && appliedPromo.discountAmount > 0
                  ? `Bayar ${Math.max(1, 11 - appliedPromo.discountMonths)} Bulan, Aktif 12 Bulan`
                  : activePlan.billingNote}).
              </p>

              {/* Form Kode Promo / Mitra (berlaku untuk semua paket berbayar, tidak muncul di Coba Gratis) */}
              <div className="rounded-2xl border border-indigo-200/80 bg-indigo-50/50 p-3.5">
                <label className="flex items-center gap-1.5 text-xs font-bold text-indigo-950">
                  <Tag size={14} className="text-indigo-700" aria-hidden="true" />
                  Kode Promo / Kode Mitra (Opsional)
                </label>
                <div className="mt-2 flex flex-wrap gap-2 sm:flex-nowrap">
                  <input
                    type="text"
                    value={promoInput}
                    disabled={busy || promoBusy}
                    maxLength={40}
                    autoCapitalize="characters"
                    placeholder="Contoh: KUNINGAN10"
                    onChange={(e) => {
                      const next = e.target.value.toUpperCase().replace(/\s+/g, "");
                      setPromoInput(next);
                      setPromoError("");
                      if (appliedPromo && next !== appliedPromo.code) {
                        setAppliedPromo(null);
                      }
                    }}
                    className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold tracking-wide text-[#142137] uppercase"
                  />
                  {appliedPromo ? (
                    <button
                      type="button"
                      onClick={clearPromoCode}
                      disabled={busy}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50 cursor-pointer"
                    >
                      <X size={14} /> Hapus
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy || promoBusy || !promoInput.trim()}
                      onClick={() => void applyPromoCode()}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-700 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-indigo-800 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
                    >
                      {promoBusy ? <Loader2 size={14} className="animate-spin" /> : null}
                      Terapkan
                    </button>
                  )}
                </div>
                {promoError && (
                  <p role="alert" className="mt-2 text-xs font-semibold text-rose-700">
                    {promoError}
                  </p>
                )}
                {appliedPromo && (
                  <div className="mt-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                    <p className="font-bold">
                      ✓ Kode {appliedPromo.code} diterapkan — {appliedPromo.label}
                    </p>
                    {appliedPromo.discountAmount > 0 ? (
                      <p className="mt-0.5 text-emerald-800">
                        Potongan {appliedPromo.discountMonths} bulan (<strong>-{formatRupiah(appliedPromo.discountAmount)}</strong>) → Total tagihan tahunan:{" "}
                        <strong>{formatRupiah(appliedPromo.finalAmount)} / tahun</strong> (Aktif 12 Bulan).
                      </p>
                    ) : (
                      <p className="mt-0.5 text-emerald-800">
                        Kode mitra tercatat{appliedPromo.partnerName ? ` (${appliedPromo.partnerName})` : ""}. Tagihan tahunan: <strong>{formatRupiah(appliedPromo.finalAmount)} / tahun</strong> (Aktif 12 Bulan).
                      </p>
                    )}
                  </div>
                )}
              </div>
            </fieldset>

            <div className="flex items-start gap-2.5 rounded-2xl border border-amber-300/80 bg-amber-50/90 p-3.5 text-xs leading-5 text-amber-950">
              <Lock size={15} className="mt-0.5 shrink-0 text-amber-700" aria-hidden="true" />
              <p>
                <strong>Identitas Lembaga Dikunci Permanen:</strong> Pastikan <strong>Nama Sekolah / PKBM</strong> dan <strong>NPSN</strong> diisi dengan benar. Kedua data ini hanya dapat diinput <strong>satu kali saat pendaftaran</strong> dan otomatis terkunci permanen setelah akun dibuat agar tidak dapat diubah atau dipinjamkan ke sekolah lain.
              </p>
            </div>

            <label className="block text-sm font-semibold">
              Nama sekolah / PKBM <span className="text-xs font-bold text-amber-700">(Diinput sekali · Dikunci permanen)</span>
              <input
                className={inputClass}
                required
                minLength={2}
                maxLength={200}
                placeholder="Contoh: PKBM Al Barokah"
                value={form.namaSekolah}
                onChange={(e) => setForm((prev) => ({ ...prev, namaSekolah: e.target.value }))}
              />
            </label>

            <label className="block text-sm font-semibold">
              NPSN <span className="text-xs font-bold text-amber-700">(Wajib · Dikunci permanen)</span>
              <input
                className={inputClass}
                required
                autoCapitalize="characters"
                pattern="([0-9]{8}|[PpKk][0-9]{7})"
                title="Masukkan 8 angka atau huruf P/K diikuti 7 angka."
                aria-describedby="npsn-help"
                maxLength={8}
                placeholder="Contoh: P9988776"
                value={form.npsn}
                onChange={(e) => setForm({ ...form, npsn: e.target.value.toUpperCase() })}
              />
              <span id="npsn-help" className="mt-2 block text-xs font-normal text-slate-600">
                Wajib diisi satu kali saat pendaftaran (8 angka, atau huruf P/K diikuti 7 angka). Setelah terdaftar, NPSN terkunci permanen untuk lembaga ini.
              </span>
            </label>

            <RegionCascadeSelect
              value={region}
              onChange={setRegion}
              disabled={busy}
              selectClassName={inputClass}
            />

            <label className="block text-sm font-semibold">
              Nama penanggung jawab
              <input
                className={inputClass}
                required
                minLength={2}
                maxLength={120}
                value={form.namaKontak}
                onChange={(e) => setForm({ ...form, namaKontak: e.target.value })}
              />
            </label>

            <label className="block text-sm font-semibold">
              Email penanggung jawab
              <input
                className={inputClass}
                type="email"
                required
                maxLength={254}
                placeholder="admin@pkbmanda.sch.id"
                value={form.emailKontak}
                onChange={(e) => setForm({ ...form, emailKontak: e.target.value })}
              />
            </label>

            <label className="block text-sm font-semibold">
              Nomor telepon / WhatsApp
              <input
                className={inputClass}
                type="tel"
                required
                minLength={6}
                maxLength={30}
                placeholder="081234567890"
                value={form.teleponKontak}
                onChange={(e) => setForm({ ...form, teleponKontak: e.target.value })}
              />
            </label>

            {error && <p role="alert" className="text-sm font-semibold text-rose-700">{error}</p>}

            <button
              disabled={busy}
              className="flex w-full items-center justify-center gap-2.5 rounded-xl bg-[#0c192d] px-4 py-3.5 font-bold text-white transition hover:bg-[#132643] disabled:cursor-not-allowed disabled:opacity-75"
            >
              {busy ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : null}
              <span>{busy ? "Mengirim & menyinkronkan pendaftaran..." : "Kirim pendaftaran"}</span>
            </button>
          </form>
        )}

        <Link to="/" className="mt-6 inline-block text-sm font-semibold text-[#80643a] underline">
          Kembali ke beranda
        </Link>
      </div>

      <TrialSignupModal
        open={trialModalOpen}
        onClose={closeTrialModal}
        initialPlan={queryPlan ? resolvePlanSlug(queryPlan) : "pro"}
        onSwitchToAnnual={closeTrialModal}
      />
    </main>
  );
}
