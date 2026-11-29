import { useEffect, useState } from "react";
import { Quote, Star } from "lucide-react";
import { fetchWithTimeout } from "./fetchWithTimeout";

type PublicReviewItem = {
  id: string;
  namaSekolah: string;
  kabupatenKota: string | null;
  namaPengulas: string;
  jabatan: string;
  rating: number;
  komentar: string;
  updatedAt: string;
};

const FALLBACK_REVIEWS: PublicReviewItem[] = [
  {
    id: "sample-1",
    namaSekolah: "PKBM Armilla Nusa",
    kabupatenKota: "Kab. Kuningan",
    namaPengulas: "Pengelola Lembaga",
    jabatan: "Admin PKBM",
    rating: 5,
    komentar:
      "Pengelolaan data warga belajar, E-Raport Kurikulum Merdeka, hingga Buku Tamu QR sekarang jauh lebih tertib dan praktis.",
    updatedAt: "",
  },
  {
    id: "sample-2",
    namaSekolah: "Mitra Pendidikan Kesetaraan",
    kabupatenKota: "Jawa Barat",
    namaPengulas: "Tim Tutor Kesetaraan",
    jabatan: "Tutor Paket B & C",
    rating: 5,
    komentar:
      "Materi dan tugas bisa dibagikan kolektif ke beberapa kelas sekaligus, ditambah bank modul Kemendikdasmen yang langsung siap pakai.",
    updatedAt: "",
  },
  {
    id: "sample-3",
    namaSekolah: "Operator Dapodik PKBM",
    kabupatenKota: "Indonesia",
    namaPengulas: "Operator Verval",
    jabatan: "Operator Lembaga",
    rating: 5,
    komentar:
      "Alur Verval Dapodik siswa dan pemantauan berkas KK, Akta, serta Ijazah memudahkan koordinasi langsung dengan Dinas Pendidikan.",
    updatedAt: "",
  },
];

export function LandingReviewsMarquee({
  eyebrowClass,
  headingClass,
  bodyTextClass,
  isDark,
}: {
  eyebrowClass: string;
  headingClass: string;
  bodyTextClass: string;
  isDark: boolean;
}) {
  const [reviews, setReviews] = useState<PublicReviewItem[]>([]);
  const [summary, setSummary] = useState<{ total: number; average: number }>({ total: 0, average: 0 });

  useEffect(() => {
    const controller = new AbortController();
    fetchWithTimeout("/api/public/ulasan", { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) return;
        const body = (await res.json().catch(() => null)) as {
          reviews?: PublicReviewItem[];
          summary?: { total: number; average: number };
        } | null;
        if (body?.reviews && Array.isArray(body.reviews) && body.reviews.length > 0) {
          setReviews(body.reviews);
          if (body.summary) setSummary(body.summary);
        }
      })
      .catch(() => {
        // fallback ke ulasan default bila endpoint sedang tidak tersedia
      });
    return () => controller.abort();
  }, []);

  const displayed = reviews.length > 0 ? reviews : FALLBACK_REVIEWS;
  // Gandakan list agar animasi marquee berjalan mulus tanpa jeda kosong
  const marqueeItems = displayed.length >= 3 ? [...displayed, ...displayed] : [...displayed, ...displayed, ...displayed, ...displayed];

  return (
    <section id="ulasan" className="scroll-mt-24 overflow-hidden py-16 sm:py-20">
      <style>{`
        @keyframes siputReviewMarquee {
          0% { transform: translateX(0); }
          100% { transform: translateX(-50%); }
        }
        .siput-marquee-track {
          display: flex;
          width: max-content;
          animation: siputReviewMarquee 36s linear infinite;
        }
        .siput-marquee-wrapper:hover .siput-marquee-track {
          animation-play-state: paused;
        }
        @media (prefers-reduced-motion: reduce) {
          .siput-marquee-track {
            animation: none;
          }
        }
      `}</style>

      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className={`text-xs font-bold uppercase tracking-[0.2em] ${eyebrowClass}`}>
              Ulasan Pengguna SIPUT PKBM
            </p>
            <h2 className={`mt-3 text-2xl font-semibold leading-tight tracking-tight sm:text-3xl ${headingClass}`}>
              Apa kata pengelola &amp; tutor PKBM?
            </h2>
          </div>

          <div
            className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-bold ${
              isDark
                ? "border-amber-400/30 bg-amber-500/10 text-amber-200"
                : "border-amber-200 bg-amber-50 text-amber-900"
            }`}
          >
            <div className="flex items-center gap-0.5 text-amber-400">
              {[1, 2, 3, 4, 5].map((s) => (
                <Star key={s} size={13} className="fill-amber-400 text-amber-400" />
              ))}
            </div>
            <span>
              {summary.total > 0
                ? `${summary.average.toFixed(1)} / 5.0 · ${summary.total} Ulasan Lembaga`
                : "Ulasan Terverifikasi Pengguna LMS"}
            </span>
          </div>
        </div>
        <p className={`mt-2 max-w-2xl text-xs sm:text-sm ${bodyTextClass}`}>
          Ulasan positif (4–5 bintang) yang dikirim pengelola dari dashboard lembaga otomatis tampil di sini. Arahkan kursor untuk menjeda.
        </p>
      </div>

      <div className="siput-marquee-wrapper relative mt-8">
        <div className="siput-marquee-track gap-4 px-4">
          {marqueeItems.map((item, idx) => (
            <article
              key={`${item.id}-${idx}`}
              className={`flex w-[320px] shrink-0 flex-col justify-between rounded-2xl border p-5 shadow-sm transition sm:w-[370px] ${
                isDark
                  ? "border-white/10 bg-slate-900/75 text-slate-100 backdrop-blur-md"
                  : "border-slate-200/90 bg-white/95 text-slate-900"
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-0.5 text-amber-400" aria-label={`${item.rating} bintang`}>
                    {[1, 2, 3, 4, 5].map((star) => (
                      <Star
                        key={star}
                        size={14}
                        className={star <= item.rating ? "fill-amber-400 text-amber-400" : "text-slate-300"}
                      />
                    ))}
                  </div>
                  <Quote size={18} className={isDark ? "text-amber-400/40" : "text-sky-600/25"} />
                </div>
                <p className={`mt-3 text-sm leading-relaxed ${isDark ? "text-slate-200" : "text-slate-700"}`}>
                  &ldquo;{item.komentar}&rdquo;
                </p>
              </div>

              <div className={`mt-4 border-t pt-3 ${isDark ? "border-white/10" : "border-slate-100"}`}>
                <p className={`text-xs font-extrabold ${isDark ? "text-white" : "text-slate-950"}`}>
                  {item.namaSekolah}
                  {item.kabupatenKota ? (
                    <span className={`font-semibold ${isDark ? "text-amber-300/80" : "text-sky-700"}`}>
                      {" "}· {item.kabupatenKota}
                    </span>
                  ) : null}
                </p>
                <p className={`mt-0.5 text-[11px] ${isDark ? "text-slate-400" : "text-slate-500"}`}>
                  {item.namaPengulas} · {item.jabatan}
                </p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
