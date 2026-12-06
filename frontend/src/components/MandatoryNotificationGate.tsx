import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Bell, BellOff, BellRing, CheckCircle2, Loader2, RefreshCw, Send, X } from "lucide-react";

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
const NATIVE_PROMPTED_SESSION_KEY = "siput_notif_native_prompted_v1";
const PERMISSION_SYNC_EVENT = "siput-notification-permission-changed";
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

function broadcastPermissionChange(next: PermissionStateKind) {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new CustomEvent<PermissionStateKind>(PERMISSION_SYNC_EVENT, { detail: next }));
  } catch {
    // ignore
  }
}

/**
 * Koordinator notifikasi realtime non-blocking.
 * Tidak pernah memblokir atau menahan akses pengguna ke dashboard LMS.
 * Membiarkan browser menampilkan prompt izin bawaan secara natural (sekali per sesi)
 * dan menjalankan polling notifikasi realtime saat izin telah diberikan.
 */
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
  const syncedRef = useRef(false);
  const pollingRef = useRef(false);
  const storageKey = `${LAST_SEEN_PREFIX}${schoolSlug || schoolName || "school"}:${role}`;

  // Biarkan browser memunculkan prompt izin bawaan secara natural sekali per sesi (non-blocking)
  useEffect(() => {
    if (typeof window === "undefined" || typeof Notification === "undefined") return;
    if (Notification.permission !== "default") return;

    let alreadyPrompted = false;
    try {
      alreadyPrompted = sessionStorage.getItem(NATIVE_PROMPTED_SESSION_KEY) === "1";
      if (!alreadyPrompted) {
        sessionStorage.setItem(NATIVE_PROMPTED_SESSION_KEY, "1");
      }
    } catch {
      // ignore storage access issues
    }
    if (alreadyPrompted) return;

    let cancelled = false;
    try {
      const maybePromise = Notification.requestPermission();
      if (maybePromise && typeof maybePromise.then === "function") {
        void maybePromise
          .then((result) => {
            if (cancelled) return;
            setPermission(result);
            broadcastPermissionChange(result);
            if (result === "granted") {
              syncedRef.current = true;
              void syncNotificationSubscription("granted");
            }
          })
          .catch(() => {
            // Browser memerlukan interaksi pengguna; biarkan tetap non-blocking
          });
      }
    } catch {
      // Browser tidak mengizinkan requestPermission otomatis; pengguna tetap bebas memakai LMS
    }

    return () => {
      cancelled = true;
    };
  }, []);

  // Sinkronkan status izin jika berubah dari pengaturan browser atau tombol opsional di panel notifikasi
  useEffect(() => {
    const refreshPermission = () => {
      setPermission(getNotificationPermissionSafe());
    };
    const onPermissionSync = (event: Event) => {
      const detail = (event as CustomEvent<PermissionStateKind>).detail;
      setPermission(detail ?? getNotificationPermissionSafe());
    };
    window.addEventListener("focus", refreshPermission);
    document.addEventListener("visibilitychange", refreshPermission);
    window.addEventListener(PERMISSION_SYNC_EVENT, onPermissionSync);
    return () => {
      window.removeEventListener("focus", refreshPermission);
      document.removeEventListener("visibilitychange", refreshPermission);
      window.removeEventListener(PERMISSION_SYNC_EVENT, onPermissionSync);
    };
  }, []);

  // Jalankan polling notifikasi realtime hanya ketika izin browser sudah diberikan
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

  // Tidak pernah merender layar/modal pemblokir akses LMS
  return null;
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
  const [permission, setPermission] = useState<PermissionStateKind>(() => getNotificationPermissionSafe());
  const [requestingPermission, setRequestingPermission] = useState(false);
  const [permissionNote, setPermissionNote] = useState("");

  const syncLocalPermission = useCallback(() => {
    setPermission(getNotificationPermissionSafe());
  }, []);

  useEffect(() => {
    const onPermissionSync = (event: Event) => {
      const detail = (event as CustomEvent<PermissionStateKind>).detail;
      setPermission(detail ?? getNotificationPermissionSafe());
    };
    window.addEventListener("focus", syncLocalPermission);
    document.addEventListener("visibilitychange", syncLocalPermission);
    window.addEventListener(PERMISSION_SYNC_EVENT, onPermissionSync);
    return () => {
      window.removeEventListener("focus", syncLocalPermission);
      document.removeEventListener("visibilitychange", syncLocalPermission);
      window.removeEventListener(PERMISSION_SYNC_EVENT, onPermissionSync);
    };
  }, [syncLocalPermission]);

  const handleEnableNotifications = useCallback(async () => {
    if (requestingPermission) return;
    if (typeof Notification === "undefined") {
      setPermission("unsupported");
      broadcastPermissionChange("unsupported");
      return;
    }
    setRequestingPermission(true);
    setPermissionNote("");
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      broadcastPermissionChange(result);
      if (result === "granted") {
        await syncNotificationSubscription("granted");
        await showBrowserNotification({
          title: `Notifikasi ${schoolName || "SIPUT PKBM"} Aktif`,
          body: `Anda akan menerima informasi pengumuman, jadwal KBM, tugas, CBT, dan e-raport dari ${schoolName || "sekolah Anda"}.`,
          tag: "siput-notif-activated",
        });
        setPermissionNote("Notifikasi browser berhasil diaktifkan.");
      } else if (result === "denied") {
        setPermissionNote("Izin notifikasi diblokir di browser. Anda tetap bisa memakai LMS seperti biasa atau mengizinkannya kapan saja lewat ikon pengaturan situs di bilah alamat.");
      }
    } catch {
      setPermissionNote("Tidak dapat meminta izin notifikasi di browser ini. Anda tetap dapat membaca riwayat notifikasi di bawah.");
    } finally {
      setRequestingPermission(false);
    }
  }, [requestingPermission, schoolName]);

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
      syncLocalPermission();
      setPermissionNote("");
      void loadFeed();
    }
  }, [open, loadFeed, syncLocalPermission]);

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
        title={
          permission === "granted"
            ? "Notifikasi Realtime Sekolah (Aktif)"
            : "Notifikasi Realtime Sekolah (Opsional)"
        }
        aria-label="Notifikasi Realtime Sekolah"
        className={`relative inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border transition ${
          isDark
            ? "border-slate-700/80 bg-slate-800/80 text-amber-300 hover:bg-slate-700"
            : "border-slate-200 bg-white/90 text-sky-700 hover:bg-sky-50"
        }`}
      >
        <Bell size={17} aria-hidden="true" />
        {permission === "granted" && (
          <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-emerald-500" />
        )}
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
                {/* Pengaturan Opsional Notifikasi Browser */}
                <div
                  className={`rounded-2xl border p-3.5 text-xs ${
                    permission === "granted"
                      ? "border-emerald-200 bg-emerald-50/70 text-emerald-950"
                      : permission === "denied"
                        ? "border-amber-200 bg-amber-50/70 text-amber-950"
                        : "border-slate-200 bg-slate-50 text-slate-800"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex min-w-0 items-center gap-2">
                      {permission === "granted" ? (
                        <CheckCircle2 size={16} className="shrink-0 text-emerald-600" aria-hidden="true" />
                      ) : permission === "denied" ? (
                        <BellOff size={16} className="shrink-0 text-amber-600" aria-hidden="true" />
                      ) : (
                        <BellRing size={16} className="shrink-0 text-sky-600" aria-hidden="true" />
                      )}
                      <div className="min-w-0">
                        <p className="font-extrabold">
                          {permission === "granted"
                            ? "Notifikasi Browser Aktif"
                            : permission === "denied"
                              ? "Notifikasi Browser Nonaktif (Diblokir)"
                              : permission === "unsupported"
                                ? "Notifikasi Browser Tidak Didukung"
                                : "Notifikasi Browser Belum Aktif (Opsional)"}
                        </p>
                        <p className="mt-0.5 text-[11px] opacity-85">
                          {permission === "granted"
                            ? "Pemberitahuan pengumuman, tugas, CBT, dan e-raport akan muncul langsung di perangkat ini."
                            : permission === "denied"
                              ? "Anda tetap dapat menggunakan semua fitur LMS. Untuk mengaktifkan, izinkan Notifikasi lewat ikon gembok/pengaturan situs di bilah alamat browser."
                              : permission === "unsupported"
                                ? "Riwayat pengumuman sekolah tetap dapat dibaca langsung di panel ini."
                                : "Aktifkan secara opsional agar pemberitahuan sekolah langsung muncul di perangkat Anda."}
                        </p>
                      </div>
                    </div>

                    {permission === "default" && (
                      <button
                        type="button"
                        disabled={requestingPermission}
                        onClick={() => void handleEnableNotifications()}
                        className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-sky-700 px-3 py-1.5 text-xs font-extrabold text-white transition hover:bg-sky-800 disabled:opacity-60"
                      >
                        {requestingPermission ? <Loader2 size={13} className="animate-spin" /> : <BellRing size={13} />}
                        {requestingPermission ? "Meminta Izin..." : "Aktifkan Notifikasi"}
                      </button>
                    )}

                    {permission === "denied" && (
                      <button
                        type="button"
                        onClick={() => {
                          const next = getNotificationPermissionSafe();
                          setPermission(next);
                          broadcastPermissionChange(next);
                          if (next === "granted") {
                            void syncNotificationSubscription("granted");
                            setPermissionNote("Notifikasi browser kini aktif.");
                          } else {
                            setPermissionNote("Status browser masih diblokir. Ubah izin Notifikasi ke 'Allow' di bilah alamat lalu cek lagi jika ingin mengaktifkan.");
                          }
                        }}
                        className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-xs font-extrabold text-amber-900 transition hover:bg-amber-100"
                      >
                        <RefreshCw size={12} />
                        Cek Ulang
                      </button>
                    )}
                  </div>

                  {permissionNote && (
                    <p className="mt-2 rounded-lg bg-white/80 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700">
                      {permissionNote}
                    </p>
                  )}
                </div>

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
