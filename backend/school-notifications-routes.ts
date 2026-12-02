import { randomUUID } from "crypto";
import { Router, type Request } from "express";
import { prisma } from "./db.js";
import { cleanText } from "./school-modules-shared.js";

export type NotificationRole = "ADMIN" | "GURU" | "SISWA";
export type NotificationTargetRole = "ALL" | NotificationRole;

export type NotificationSession = {
  sekolahId: string;
  peran: NotificationRole;
  nama: string;
  userId?: string | null;
};

export type SchoolNotificationItem = {
  id: string;
  title: string;
  body: string;
  targetRole: NotificationTargetRole;
  senderName: string;
  senderRole: NotificationRole;
  url: string;
  createdAt: string;
};

type DeviceSubscriptionRecord = {
  key: string;
  role: NotificationRole;
  userName: string;
  permission: string;
  endpoint: string | null;
  updatedAt: string;
};

const MAX_NOTIFICATIONS_PER_SCHOOL = 30;
const MAX_SUBSCRIPTIONS_PER_SCHOOL = 250;

function notificationsSettingKey(sekolahId: string): string {
  return `school_notifications:${sekolahId}`;
}

function subscriptionsSettingKey(sekolahId: string): string {
  return `school_push_subs:${sekolahId}`;
}

function normalizeTargetRole(raw: unknown): NotificationTargetRole {
  const val = typeof raw === "string" ? raw.trim().toUpperCase() : "";
  if (val === "SISWA" || val === "GURU" || val === "ADMIN") return val;
  return "ALL";
}

function safeInternalPath(raw: unknown): string {
  const cleaned = cleanText(raw, 200);
  if (!cleaned) return "/";
  if (cleaned.startsWith("/") && !cleaned.startsWith("//")) return cleaned;
  return "/";
}

async function readSchoolNotifications(sekolahId: string): Promise<SchoolNotificationItem[]> {
  try {
    const row = await prisma.platformSetting.findUnique({
      where: { key: notificationsSettingKey(sekolahId) },
      select: { value: true },
    });
    if (!row?.value) return [];
    const parsed = JSON.parse(row.value);
    return Array.isArray(parsed) ? (parsed as SchoolNotificationItem[]) : [];
  } catch {
    return [];
  }
}

async function writeSchoolNotifications(sekolahId: string, items: SchoolNotificationItem[]): Promise<void> {
  const trimmed = items.slice(0, MAX_NOTIFICATIONS_PER_SCHOOL);
  await prisma.platformSetting.upsert({
    where: { key: notificationsSettingKey(sekolahId) },
    update: { value: JSON.stringify(trimmed) },
    create: { key: notificationsSettingKey(sekolahId), value: JSON.stringify(trimmed) },
  });
}

async function readSchoolSubscriptions(sekolahId: string): Promise<DeviceSubscriptionRecord[]> {
  try {
    const row = await prisma.platformSetting.findUnique({
      where: { key: subscriptionsSettingKey(sekolahId) },
      select: { value: true },
    });
    if (!row?.value) return [];
    const parsed = JSON.parse(row.value);
    return Array.isArray(parsed) ? (parsed as DeviceSubscriptionRecord[]) : [];
  } catch {
    return [];
  }
}

export function schoolNotificationRoutes(
  resolveSession: (req: Request) => Promise<NotificationSession | null>,
) {
  const router = Router();

  // GET /api/notifications/feed — Returns realtime notifications for the active school & user role
  router.get("/feed", async (req, res) => {
    try {
      const session = await resolveSession(req);
      if (!session?.sekolahId) {
        return res.status(401).json({ error: "Sesi tidak valid." });
      }

      const sinceRaw = typeof req.query.since === "string" ? req.query.since.trim() : "";
      const sinceMs = sinceRaw ? Date.parse(sinceRaw) : Number.NaN;

      const [school, allItems, subs] = await Promise.all([
        prisma.sekolah.findUnique({
          where: { id: session.sekolahId },
          select: { nama: true },
        }),
        readSchoolNotifications(session.sekolahId),
        session.peran === "ADMIN" ? readSchoolSubscriptions(session.sekolahId) : Promise.resolve([]),
      ]);

      const visible = allItems.filter(
        (item) => item.targetRole === "ALL" || item.targetRole === session.peran || session.peran === "ADMIN",
      );
      const fresh = Number.isFinite(sinceMs)
        ? visible.filter((item) => Date.parse(item.createdAt) > sinceMs)
        : visible;

      return res.json({
        schoolName: school?.nama ?? "PKBM",
        serverTime: new Date().toISOString(),
        notifications: fresh.slice(0, 20),
        total: visible.length,
        activeSubscribers: session.peran === "ADMIN" ? subs.length : undefined,
      });
    } catch (error) {
      console.error("Gagal memuat notifikasi sekolah:", error);
      return res.status(503).json({ error: "Notifikasi belum tersedia." });
    }
  });

  // POST /api/notifications/subscribe — Records PWA notification opt-in / subscription per school
  router.post("/subscribe", async (req, res) => {
    try {
      const session = await resolveSession(req);
      if (!session?.sekolahId) {
        return res.status(401).json({ error: "Sesi tidak valid." });
      }

      const permission = cleanText(req.body?.permission, 20) || "granted";
      const endpoint = cleanText(req.body?.subscription?.endpoint, 500) || null;
      const deviceId = cleanText(req.body?.deviceId, 80) || `${session.peran}:${session.userId || session.nama}`;
      const recordKey = endpoint ? `ep:${endpoint.slice(-64)}` : `dev:${deviceId}`;

      const existing = await readSchoolSubscriptions(session.sekolahId);
      const next: DeviceSubscriptionRecord[] = [
        {
          key: recordKey,
          role: session.peran,
          userName: session.nama,
          permission,
          endpoint,
          updatedAt: new Date().toISOString(),
        },
        ...existing.filter((item) => item.key !== recordKey),
      ].slice(0, MAX_SUBSCRIPTIONS_PER_SCHOOL);

      await prisma.platformSetting.upsert({
        where: { key: subscriptionsSettingKey(session.sekolahId) },
        update: { value: JSON.stringify(next) },
        create: { key: subscriptionsSettingKey(session.sekolahId), value: JSON.stringify(next) },
      });

      return res.json({ ok: true, activeSubscribers: next.length });
    } catch (error) {
      console.error("Gagal menyimpan preferensi notifikasi:", error);
      return res.status(503).json({ error: "Gagal menyimpan status notifikasi." });
    }
  });

  // POST /api/notifications/send — Broadcast realtime notification to school's WB / Guru / Admin
  router.post("/send", async (req, res) => {
    try {
      const session = await resolveSession(req);
      if (!session?.sekolahId) {
        return res.status(401).json({ error: "Sesi tidak valid." });
      }
      if (session.peran !== "ADMIN" && session.peran !== "GURU") {
        return res.status(403).json({ error: "Hanya Admin Sekolah dan Guru yang dapat mengirim notifikasi." });
      }

      const title = cleanText(req.body?.title, 120);
      const body = cleanText(req.body?.body, 400);
      if (!title || !body) {
        return res.status(400).json({ error: "Judul dan isi notifikasi wajib diisi." });
      }

      const targetRole = normalizeTargetRole(req.body?.targetRole);
      const url = safeInternalPath(req.body?.url);

      const item: SchoolNotificationItem = {
        id: randomUUID(),
        title,
        body,
        targetRole,
        senderName: session.nama,
        senderRole: session.peran,
        url,
        createdAt: new Date().toISOString(),
      };

      const existing = await readSchoolNotifications(session.sekolahId);
      await writeSchoolNotifications(session.sekolahId, [item, ...existing]);

      return res.status(201).json({
        notification: item,
        message: "Notifikasi realtime berhasil dikirim ke pengguna sekolah.",
      });
    } catch (error) {
      console.error("Gagal mengirim notifikasi sekolah:", error);
      return res.status(503).json({ error: "Notifikasi belum dapat dikirim." });
    }
  });

  return router;
}
