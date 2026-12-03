import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Bell, BellRing, CheckCircle2, Loader2, RefreshCw, Send, ShieldAlert, X } from "lucide-react";

type RoleKind = "ADMIN" | "GURU" | "SISWA";
type TargetRoleKind = "ALL" | RoleKind;

export type SchoolNotificationItem = {
  id: string;
  title: string;
  body: string;
  targetRole: TargetRoleKind;
  senderName: string;
  senderRole: RoleKind;
  url: string;
  createdAt: string;
};

type PermissionStateKind = NotificationPermission | "unsupported";

const DEVICE_ID_STORAGE_KEY = "siput_pwa_device_id_v1";
const LAST_SEEN_PREFIX = "siput_notif_last_seen_v1:";
const UNSUPPORTED_DISMISSED_KEY = "siput_notif_unsupported_ack_v1";
const POLL_INTERVAL_MS = 30_000;

function getNotificationPermissionSafe(): PermissionStateKind {
  if (typeof window === "undefined" || typeof Notification === "undefined") {
    return "unsupported";
  }
  return Notification.permission;
}

function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing) return existing;
    const generated =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `dev-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, generated);
    return generated;
  } catch {
    return `dev-${Date.now()}`;
  }
}

async function showBrowserNotification(params: {
  title: string;
  body: string;
  tag?: string;
  url?: string;
}): Promise<void> {
  if (typeof window === "undefined" || typeof Notification === "undefined") return;
  if (Notification.permission !== "granted") return;

  const options: NotificationOptions = {
    body: params.body,
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
    tag: params.tag || `siput-notif-${Date.now()}`,
    data: { url: params.url || "/" },
  };

  try {
    if ("serviceWorker" in navigator) {
      const registration = await navigator.serviceWorker.ready;
      if (registration && typeof registration.showNotification === "function") {
        await registration.showNotification(params.title, options);
        return;
      }
    }
  } catch {
    // Fallback to window.Notification below
  }

  try {
    const notif = new Notification(params.title, options);
    notif.onclick = () => {
      window.focus();
      notif.close();
    };
  } catch {
    // Ignore if blocked by browser context
  }
}

async function syncNotificationSubscription(permission: string): Promise<void> {
  try {
    let subscription: PushSubscriptionJSON | null = null;
    if ("serviceWorker" in navigator && "PushManager" in window) {
      try {
        const reg = await navigator.serviceWorker.ready;
        const existingSub = await reg.pushManager.getSubscription();
        if (existingSub) {
          subscription = existingSub.toJSON();
        }
      } catch {
        // PushManager optional when VAPID is not set
      }
    }
    await fetch("/api/notifications/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({
        permission,
        deviceId: getOrCreateDeviceId(),
        subscription,
      }),
    });
  } catch {
    // Non-blocking sync
  }
}

function roleDisplayLabel(role: RoleKind): string {
  if (role === "ADMIN") return "Admin Sekolah";
  if (role === "GURU") return "Guru / Tutor";
  return "Warga Belajar (Siswa)";
}

export function MandatoryNotificationGate({
  schoolName,
  role,
  schoolSlug,
}: {
  schoolName: string;
  role: RoleKind;
  schoolSlug?: string | null;
}) {
  const [permission, setPermission] = useState<PermissionStateKind>(() => getNotificationPermissionSafe());
  const [requesting, setRequesting] = useState(false);
  const [statusNote, setStatusNote] = useState("");
  const [unsupportedDismissed, setUnsupportedDismissed] = useState(() => {
    try {
      return sessionStorage.getItem(UNSUPPORTED_DISMISSED_KEY) === "1";
    } catch {
      return false;
    }
  });

  const syncedRef = useRef(false);
  const pollingRef = useRef(false);
  const storageKey = `${LAST_SEEN_PREFIX}${schoolSlug || schoolName || "school"}:${role}`;

  // Sync permission status if user changes it in browser settings or returns to tab
  useEffect(() => {
    const refreshPermission = () => {
      setPermission(getNotificationPermissionSafe());
    };
    window.addEventListener("focus", refreshPermission);
    document.addEventListener("visibilitychange", refreshPermission);
    return () => {
      window.removeEventListener("focus", refreshPermission);
      document.removeEventListener("visibilitychange", refreshPermission);
    };
  }, []);

  // Once granted, register subscription once and poll realtime school notifications
  useEffect(() => {
    if (permission !== "granted") return;

    if (!syncedRef.current) {
      syncedRef.current = true;
      void syncNotificationSubscription("granted");
    }

    let cancelled = false;

    const pollFeed = async (initial: boolean) => {
      if (cancelled || pollingRef.current) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      pollingRef.current = true;
      try {
        let lastSeen = "";
        try {
          lastSeen = localStorage.getItem(storageKey) || "";
        } catch {
          lastSeen = "";
        }
        const query = lastSeen ? `?since=${encodeURIComponent(lastSeen)}` : "";
        const res = await fetch(`/api/notifications/feed${query}`, {
          credentials: "same-origin",
          cache: "no-store",
        });
        if (!res.ok) return;
        const body = (await res.json().catch(() => null)) as {
          schoolName?: string;
          serverTime?: string;
          notifications?: SchoolNotificationItem[];
        } | null;
        if (cancelled || !body) return;

        const items = Array.isArray(body.notifications) ? body.notifications : [];
        if (initial && !lastSeen) {
          // Baseline on first load so historical notifications don't spam the user
          const latestTimestamp = items[0]?.createdAt || body.serverTime || new Date().toISOString();
          try {
            localStorage.setItem(storageKey, latestTimestamp);
          } catch {
            // ignore storage errors
          }
          return;
        }

        if (items.length > 0) {
          const newestFirst = [...items].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
          const latestTimestamp = newestFirst[0].createdAt;
          try {
            localStorage.setItem(storageKey, latestTimestamp);
          } catch {
            // ignore
          }
          // Deliver up to 3 freshest notifications in chronological order
          const toDeliver = newestFirst.slice(0, 3).reverse();
          for (const item of toDeliver) {
            const prefix = body.schoolName || schoolName || "SIPUT PKBM";
            await showBrowserNotification({
              title: `${prefix} • ${item.title}`,
              body: item.body,
              tag: `school-notif-${item.id}`,
              url: item.url || "/",
            });
          }
        }
      } catch {
        // Silent retry on next interval
      } finally {
        pollingRef.current = false;
      }
    };

    void pollFeed(true);
    const intervalId = window.setInterval(() => {
      void pollFeed(false);
    }, POLL_INTERVAL_MS);

    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void pollFeed(false);
      }
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [permission, schoolName, storageKey]);

  const handleRequestPermission = useCallback(async () => {
    if (requesting) return;
    if (typeof Notification === "undefined") {
      setPermission("unsupported");
      return;
    }
    setRequesting(true);
    setStatusNote("");
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result === "granted") {
        syncedRef.current = true;
        await syncNotificationSubscription("granted");
        await showBrowserNotification({
          title: `Notifikasi ${schoolName || "SIPUT PKBM"} Aktif`,
          body: `Halo ${roleDisplayLabel(role)}! Anda akan menerima informasi KBM, tugas, CBT, dan pengumuman realtime dari ${schoolName || "sekolah Anda"}.`,
          tag: "siput-notif-activated",
        });
      } else if (result === "denied") {
        setStatusNote("Izin notifikasi ditolak browser. Ikuti langkah di bawah untuk mengizinkan kembali.");
      } else {
        setStatusNote("Klik tombol di bawah lalu pilih 'Izinkan / Allow' pada popup browser.");
      }
    } catch {
      setStatusNote("Gagal meminta izin notifikasi. Pastikan browser mengizinkan notifikasi situs ini.");
    } finally {
      setRequesting(false);
    }
  }, [requesting, role, schoolName]);

  if (permission === "granted") return null;
  if (permission === "unsupported" && unsupportedDismissed) return null;
  if (typeof document === "undefined") return null;

  const isDenied = permission === "denied";
  const isUnsupported = permission === "unsupported";

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="mandatory-notif-title"
      className="fixed inset-0 z-[200] flex items-center justify-center overflow-y-auto bg-slate-950/80 p-3 backdrop-blur-md sm:p-4"
    >
      <div className="flex max-h-[calc(100dvh-1.5rem)] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl sm:rounded-3xl">
        {/* Header Banner */}
        <div className="shrink-0 bg-gradient-to-br from-sky-900 via-sky-800 to-cyan-800 px-5 py-3.5 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-400 text-slate-950 shadow-md">
              {isDenied ? <ShieldAlert size={20} aria-hidden="true" /> : <BellRing size={20} aria-hidden="true" />}
            </div>
            <div className="min-w-0">
              <span className="inline-block rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-200">
                Wajib Aktifkan Notifikasi PWA
              </span>
              <h2 id="mandatory-notif-title" className="mt-0.5 text-base font-black leading-tight sm:text-lg">
                {isDenied
                  ? "Izin Notifikasi Masih Diblokir"
                  : isUnsupported
                    ? "Pasang Aplikasi (PWA) untuk Notifikasi"
                    : "Aktifkan Notifikasi Realtime"}
              </h2>
            </div>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-3.5 text-slate-800">
          <p className="text-xs leading-relaxed text-slate-700 sm:text-sm">
            Halo <strong>{roleDisplayLabel(role)}</strong> di <strong>{schoolName || "SIPUT PKBM"}</strong>. Untuk
            melanjutkan, aktifkan notifikasi agar Anda langsung menerima pemberitahuan realtime dari sekolah Anda:
          </p>

          <ul className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
            <li className="flex items-start gap-2">
              <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-emerald-600" aria-hidden="true" />
              <span>Pengumuman resmi &amp; informasi mendadak dari sekolah masing-masing</span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-emerald-600" aria-hidden="true" />
              <span>Jadwal KBM, materi &amp; tugas baru, serta token ujian online CBT</span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-emerald-600" aria-hidden="true" />
              <span>Pemberitahuan penerbitan E-Raport, Leger, dan SKL / Transkrip</span>
            </li>
          </ul>

          {isDenied && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs leading-relaxed text-amber-950">
              <p className="font-extrabold">Cara mengizinkan kembali di browser:</p>
              <ol className="mt-1 list-decimal space-y-0.5 pl-4">
                <li>Klik ikon <strong>gembok / pengaturan situs</strong> di sebelah kiri alamat website.</li>
                <li>Ubah izin <strong>Notifikasi (Notifications)</strong> menjadi <strong>Izinkan (Allow)</strong>.</li>
                <li>Klik tombol <strong>Saya Sudah Izinkan, Cek Ulang</strong> di bawah ini.</li>
              </ol>
            </div>
          )}

          {isUnsupported && (
            <div className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs leading-relaxed text-sky-950">
              <p className="font-extrabold">Browser perangkat ini belum mendukung notifikasi langsung:</p>
              <p className="mt-1">
                Pada iPhone/iPad (Safari), tekan tombol <strong>Bagikan (Share) → Tambahkan ke Layar Utama (Add to Home Screen)</strong>, lalu buka aplikasi SIPUT PKBM dari layar utama agar notifikasi realtime aktif.
              </p>
            </div>
          )}

          {statusNote && (
            <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
              {statusNote}
            </p>
          )}
        </div>

        {/* Pinned Action Footer */}
        <div className="shrink-0 border-t border-slate-200 bg-slate-50/90 px-5 py-3">
          <div className="flex flex-col gap-2">
            {!isUnsupported && !isDenied && (
              <button
                type="button"
                disabled={requesting}
                onClick={() => void handleRequestPermission()}
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-sky-700 px-4 py-2.5 text-sm font-extrabold text-white shadow-md transition hover:bg-sky-800 active:scale-[0.99] disabled:opacity-60"
              >
                {requesting ? <Loader2 size={17} className="animate-spin" /> : <BellRing size={17} />}
                {requesting ? "Meminta Izin Browser..." : "Aktifkan Notifikasi Sekarang"}
              </button>
            )}

            {isDenied && (
              <button
                type="button"
                onClick={() => {
                  const next = getNotificationPermissionSafe();
                  setPermission(next);
                  if (next !== "granted") {
                    setStatusNote("Notifikasi masih berstatus diblokir. Pastikan sudah diubah ke 'Izinkan' lalu muat ulang halaman.");
                  }
                }}
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-extrabold text-slate-950 shadow-md transition hover:bg-amber-400"
              >
                <RefreshCw size={16} />
                Saya Sudah Izinkan, Cek Ulang
              </button>
            )}

            {isUnsupported && (
              <button
                type="button"
                onClick={() => {
                  try {
                    sessionStorage.setItem(UNSUPPORTED_DISMISSED_KEY, "1");
                  } catch {
                    // ignore
                  }
                  setUnsupportedDismissed(true);
                }}
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-extrabold text-white transition hover:bg-slate-800"
              >
                Lanjutkan ke Portal
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function SchoolNotificationBell({
  schoolName,
  canBroadcast = false,
  isDark = false,
}: {
  schoolName: string;
  canBroadcast?: boolean;
  isDark?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<SchoolNotificationItem[]>([]);
  const [activeSubscribers, setActiveSubscribers] = useState<number | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [targetRole, setTargetRole] = useState<TargetRoleKind>("ALL");
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const loadFeed = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/notifications/feed", {
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = (await res.json().catch(() => null)) as {
        notifications?: SchoolNotificationItem[];
        activeSubscribers?: number;
      } | null;
      if (data) {
        setItems(Array.isArray(data.notifications) ? data.notifications : []);
        if (typeof data.activeSubscribers === "number") {
          setActiveSubscribers(data.activeSubscribers);
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      void loadFeed();
    }
  }, [open, loadFeed]);

  async function handleSend(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending || !title.trim() || !body.trim()) return;
    setSending(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/notifications/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          title: title.trim(),
          body: body.trim(),
          targetRole,
        }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string; message?: string } | null;
      if (!res.ok) {
        throw new Error(data?.error || "Gagal mengirim notifikasi.");
      }
      setTitle("");
      setBody("");
      setFeedback({ kind: "ok", text: data?.message || "Notifikasi realtime berhasil dikirim!" });
      await loadFeed();
    } catch (err) {
      setFeedback({
        kind: "err",
        text: err instanceof Error ? err.message : "Gagal mengirim notifikasi.",
      });
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Notifikasi Realtime Sekolah"
        aria-label="Notifikasi Realtime Sekolah"
        className={`relative inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border transition ${
          isDark
            ? "border-slate-700/80 bg-slate-800/80 text-amber-300 hover:bg-slate-700"
            : "border-slate-200 bg-white/90 text-sky-700 hover:bg-sky-50"
        }`}
      >
        <Bell size={17} aria-hidden="true" />
        <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-emerald-500" />
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Notifikasi Realtime Sekolah"
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-[150] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl"
            >
              <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-4">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-100 text-sky-700">
                    <BellRing size={18} />
                  </span>
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900">Notifikasi Realtime — {schoolName}</h3>
                    <p className="text-[11px] text-slate-500">
                      {activeSubscribers !== null
                        ? `${activeSubscribers} perangkat pengguna aktif menerima notifikasi`
                        : "Pemberitahuan langsung dari sekolah Anda"}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Tutup panel notifikasi"
                  className="cursor-pointer rounded-xl p-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-800"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="flex-1 space-y-4 overflow-y-auto p-5">
                {canBroadcast && (
                  <form onSubmit={handleSend} className="space-y-3 rounded-2xl border border-sky-200 bg-sky-50/50 p-4">
                    <p className="text-xs font-extrabold uppercase tracking-wider text-sky-900">
                      Kirim Notifikasi Realtime ke Warga Belajar / Tutor
                    </p>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Judul (misal: Jadwal Ujian CBT Paket C Besok)"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-sky-500 focus:outline-none"
                    />
                    <textarea
                      required
                      rows={2}
                      maxLength={400}
                      value={body}
                      onChange={(e) => setBody(e.target.value)}
                      placeholder="Isi pesan notifikasi yang akan muncul di HP / browser pengguna..."
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-sky-500 focus:outline-none"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <select
                        value={targetRole}
                        onChange={(e) => setTargetRole(e.target.value as TargetRoleKind)}
                        className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800"
                      >
                        <option value="ALL">Semua (Siswa WB &amp; Guru)</option>
                        <option value="SISWA">Khusus Warga Belajar (Siswa)</option>
                        <option value="GURU">Khusus Guru / Tutor</option>
                      </select>
                      <button
                        type="submit"
                        disabled={sending}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-sky-700 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-sky-800 disabled:opacity-50"
                      >
                        {sending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                        {sending ? "Mengirim..." : "Kirim Notifikasi"}
                      </button>
                    </div>
                    {feedback && (
                      <p
                        className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                          feedback.kind === "ok"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-rose-100 text-rose-800"
                        }`}
                      >
                        {feedback.text}
                      </p>
                    )}
                  </form>
                )}

                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <p className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                      Riwayat Notifikasi Sekolah
                    </p>
                    <button
                      type="button"
                      onClick={() => void loadFeed()}
                      className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-bold text-sky-700 hover:underline"
                    >
                      <RefreshCw size={12} className={loading ? "animate-spin" : ""} />
                      Muat Ulang
                    </button>
                  </div>

                  {loading && items.length === 0 ? (
                    <p className="py-6 text-center text-xs text-slate-500">Memuat notifikasi...</p>
                  ) : items.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-slate-300 py-6 text-center text-xs text-slate-500">
                      Belum ada notifikasi realtime untuk sekolah ini.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {items.map((item) => (
                        <li key={item.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <p className="font-extrabold text-slate-900">{item.title}</p>
                            <span className="shrink-0 rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-800">
                              {item.targetRole === "ALL" ? "Semua" : item.targetRole}
                            </span>
                          </div>
                          <p className="mt-1 leading-relaxed text-slate-700">{item.body}</p>
                          <p className="mt-1.5 text-[10px] text-slate-400">
                            {item.senderName} •{" "}
                            {new Date(item.createdAt).toLocaleString("id-ID", {
                              day: "numeric",
                              month: "short",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
