import { useEffect, useState } from "react";
import { CheckCircle2, MessageSquareHeart, Pencil, Send, Star } from "lucide-react";
import { describeFetchError, fetchWithTimeout, isCallerAborted } from "./fetchWithTimeout";
import { useTenantTheme } from "./TenantThemeProvider";

type SchoolReview = {
  id: string;
  namaSekolah: string;
  kabupatenKota: string | null;
  namaPengulas: string;
  jabatan: string;
  rating: number;
  komentar: string;
  tampilDiLanding: boolean;
  updatedAt: string;
};

const RATING_LABELS = ["", "Kurang", "Cukup", "Baik", "Sangat Baik", "Luar Biasa"];

export function SchoolReviewCard() {
  const isDark = useTenantTheme() === "dark";
  const [loading, setLoading] = useState(true);
  const [review, setReview] = useState<SchoolReview | null>(null);
  const [editing, setEditing] = useState(false);

  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState(0);
  const [namaPengulas, setNamaPengulas] = useState("");
  const [jabatan, setJabatan] = useState("Ketua / Pengelola PKBM");
  const [komentar, setKomentar] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetchWithTimeout("/api/sekolah/ulasan", { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) return;
        const body = (await res.json().catch(() => null)) as {
          review?: SchoolReview | null;
          defaultNama?: string;
        } | null;
        if (!body) return;
        if (body.review) {
          setReview(body.review);
          setRating(body.review.rating);
          setNamaPengulas(body.review.namaPengulas);
          setJabatan(body.review.jabatan);
          setKomentar(body.review.komentar);
          setEditing(false);
        } else {
          setNamaPengulas(body.defaultNama || "");
          setEditing(true);
        }
      })
      .catch((err) => {
        if (!isCallerAborted(err, controller.signal)) {
          setEditing(true);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setError("");
    setNotice("");
    const trimmedComment = komentar.trim();
    const trimmedName = namaPengulas.trim();
    if (trimmedName.length < 2) {
      setError("Nama pengulas minimal 2 karakter.");
      return;
    }
    if (trimmedComment.length < 10) {
      setError("Tuliskan ulasan atau masukan minimal 10 karakter.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetchWithTimeout("/api/sekolah/ulasan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rating,
          namaPengulas: trimmedName,
          jabatan: jabatan.trim() || "Pengelola PKBM",
          komentar: trimmedComment,
        }),
      });
      const body = (await res.json().catch(() => null)) as {
        review?: SchoolReview;
        message?: string;
        error?: string;
      } | null;
      if (!res.ok || !body?.review) {
        throw new Error(body?.error || "Ulasan belum dapat disimpan.");
      }
      setReview(body.review);
      setEditing(false);
      setNotice(body.message || "Terima kasih atas ulasan Anda!");
    } catch (failure) {
      setError(describeFetchError(failure, "Ulasan belum dapat disimpan."));
    } finally {
      setSaving(false);
    }
  }

  if (loading) return null;

  const activeStars = hoverRating || rating;
  const inputCls = isDark
    ? "mt-1 w-full rounded-xl border border-slate-700/80 bg-slate-900/80 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
    : "mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none";

  return (
    <div className="dashboard-glass rounded-2xl p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
              isDark ? "border border-amber-400/30 bg-amber-500/15 text-amber-300" : "bg-amber-50 text-amber-600"
            }`}
          >
            <MessageSquareHeart size={20} />
          </span>
          <div>
            <h3 className={`text-base font-bold ${isDark ? "text-white" : "text-slate-900"}`}>
              Penilaian &amp; Ulasan SIPUT PKBM
            </h3>
            <p className={`text-xs ${isDark ? "text-slate-400" : "text-slate-600"}`}>
              Bantu kami meningkatkan layanan LMS. Ulasan positif (4–5 bintang) juga akan ditayangkan di halaman utama SIPUT PKBM sebagai rekomendasi lembaga.
            </p>
          </div>
        </div>
        {review && !editing && (
          <button
            type="button"
            onClick={() => {
              setEditing(true);
              setNotice("");
              setError("");
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
              isDark
                ? "border-slate-700 bg-slate-800/80 text-slate-200 hover:border-amber-400/50 hover:text-amber-300"
                : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            <Pencil size={13} />
            Ubah Ulasan
          </button>
        )}
      </div>

      {notice && (
        <p
          role="status"
          className={`mt-4 flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
            isDark
              ? "border-emerald-500/35 bg-emerald-950/50 text-emerald-200"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          <CheckCircle2 size={14} className="shrink-0" />
          <span>{notice}</span>
        </p>
      )}
      {error && (
        <p
          role="alert"
          className={`mt-4 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
            isDark
              ? "border-rose-500/35 bg-rose-950/50 text-rose-200"
              : "border-rose-200 bg-rose-50 text-rose-700"
          }`}
        >
          {error}
        </p>
      )}

      {review && !editing ? (
        <div
          className={`mt-4 rounded-xl border p-4 ${
            isDark ? "border-slate-700/60 bg-slate-950/55" : "border-slate-200 bg-white/90"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 text-amber-400" aria-label={`Rating ${review.rating} dari 5`}>
              {[1, 2, 3, 4, 5].map((star) => (
                <Star
                  key={star}
                  size={16}
                  className={star <= review.rating ? "fill-amber-400 text-amber-400" : "text-slate-300"}
                />
              ))}
              <span className={`ml-1.5 text-xs font-bold ${isDark ? "text-amber-300" : "text-amber-700"}`}>
                {review.rating}/5 · {RATING_LABELS[review.rating] || ""}
              </span>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                review.tampilDiLanding
                  ? isDark
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "bg-emerald-100 text-emerald-800"
                  : isDark
                    ? "bg-slate-800 text-slate-300"
                    : "bg-slate-100 text-slate-600"
              }`}
            >
              {review.tampilDiLanding ? "Tayang di Landing Page" : "Masukan Internal Tim"}
            </span>
          </div>
          <p className={`mt-2.5 text-sm italic leading-relaxed ${isDark ? "text-slate-200" : "text-slate-700"}`}>
            &ldquo;{review.komentar}&rdquo;
          </p>
          <p className={`mt-2 text-xs font-semibold ${isDark ? "text-slate-400" : "text-slate-500"}`}>
            — {review.namaPengulas}, {review.jabatan} · {review.namaSekolah}
          </p>
        </div>
      ) : (
        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3.5">
          <div>
            <span className={`block text-xs font-bold ${isDark ? "text-slate-300" : "text-slate-700"}`}>
              Bagaimana pengalaman Anda menggunakan SIPUT PKBM?
            </span>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onMouseEnter={() => setHoverRating(star)}
                  onMouseLeave={() => setHoverRating(0)}
                  onClick={() => setRating(star)}
                  aria-label={`Beri ${star} bintang`}
                  className="rounded-lg p-1 transition hover:scale-110"
                >
                  <Star
                    size={24}
                    className={
                      star <= activeStars
                        ? "fill-amber-400 text-amber-400"
                        : isDark
                          ? "text-slate-600"
                          : "text-slate-300"
                    }
                  />
                </button>
              ))}
              <span className={`ml-2 text-xs font-extrabold ${isDark ? "text-amber-300" : "text-amber-700"}`}>
                {activeStars}/5 — {RATING_LABELS[activeStars]}
              </span>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className={`block text-xs font-bold ${isDark ? "text-slate-300" : "text-slate-700"}`}>
              Nama Pengulas
              <input
                type="text"
                required
                maxLength={100}
                value={namaPengulas}
                onChange={(e) => setNamaPengulas(e.target.value)}
                placeholder="Nama Ketua / Operator / Admin PKBM"
                className={inputCls}
              />
            </label>
            <label className={`block text-xs font-bold ${isDark ? "text-slate-300" : "text-slate-700"}`}>
              Jabatan
              <input
                type="text"
                maxLength={80}
                value={jabatan}
                onChange={(e) => setJabatan(e.target.value)}
                placeholder="Contoh: Ketua PKBM / Operator Dapodik"
                className={inputCls}
              />
            </label>
          </div>

          <label className={`block text-xs font-bold ${isDark ? "text-slate-300" : "text-slate-700"}`}>
            Ulasan / Feedback Anda ({komentar.trim().length}/280)
            <textarea
              required
              rows={3}
              maxLength={280}
              value={komentar}
              onChange={(e) => setKomentar(e.target.value)}
              placeholder="Contoh: SIPUT PKBM sangat membantu kami mengelola CBT, E-Raport, dan Verval siswa dengan jauh lebih rapi dan cepat..."
              className={inputCls}
            />
          </label>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className={`text-[11px] ${isDark ? "text-slate-400" : "text-slate-500"}`}>
              {rating >= 4
                ? "Ulasan bintang 4–5 akan tampil di running text ulasan halaman utama SIPUT PKBM."
                : "Penilaian bintang 1–3 disimpan khusus untuk tim pengembang sebagai bahan perbaikan."}
            </p>
            <div className="flex items-center gap-2">
              {review && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setEditing(false)}
                  className={`rounded-xl border px-3.5 py-2 text-xs font-bold ${
                    isDark ? "border-slate-700 text-slate-300 hover:bg-slate-800" : "border-slate-300 text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  Batal
                </button>
              )}
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-extrabold text-slate-950 shadow-xs transition hover:bg-amber-400 disabled:opacity-50"
              >
                <Send size={13} />
                {saving ? "Mengirim..." : review ? "Perbarui Ulasan" : "Kirim Ulasan"}
              </button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
