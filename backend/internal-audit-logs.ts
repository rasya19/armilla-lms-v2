import { createHash, timingSafeEqual } from "crypto";
import { Router, type Request, type Response } from "express";
import type { PrismaClient } from "@prisma/client";

export type LmsAuditStatus = "SUCCESS" | "WARNING" | "ERROR";

export interface LmsAuditLogItem {
  eventId: string;
  source: "pkbm-lms";
  action: string;
  actor: string;
  entityType: string;
  entityId: string;
  tenantName: string | null;
  tenantNpsn: string | null;
  module: string;
  status: LmsAuditStatus;
  reason: string | null;
  details: string;
  beforeValue: Record<string, unknown> | null;
  afterValue: Record<string, unknown> | null;
  occurredAt: string;
}

export interface InternalAuditLogsStore {
  listLogs: (params: { since: Date | null; limit: number }) => Promise<LmsAuditLogItem[]>;
}

function sha256(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

function constantTimeEquals(a: string, b: string): boolean {
  return timingSafeEqual(sha256(a), sha256(b));
}

export function extractInternalAuditToken(req: Pick<Request, "get">): string {
  const authHeader = (req.get("authorization") ?? "").trim();
  if (authHeader.toLowerCase().startsWith("bearer ")) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }
  const masterKeyHeader = (req.get("x-rasyatech-master-key") ?? "").trim();
  return masterKeyHeader;
}

export function isAuthorizedInternalAuditRequest(req: Pick<Request, "get">): boolean {
  const provided = extractInternalAuditToken(req);
  if (!provided) return false;

  const allowedSecrets = [
    process.env.MASTER_PROVISION_SECRET?.trim() || "",
    process.env.RASYATECH_MASTER_API_KEY?.trim() || "",
  ].filter(Boolean);

  if (allowedSecrets.length === 0) return false;
  return allowedSecrets.some((secret) => constantTimeEquals(provided, secret));
}

export function parseAuditLimit(raw: unknown): number {
  const parsed = typeof raw === "string" && raw.trim() ? Number.parseInt(raw.trim(), 10) : Number.NaN;
  if (!Number.isFinite(parsed)) return 200;
  return Math.min(500, Math.max(1, parsed));
}

export function parseAuditSince(raw: unknown): { ok: true; value: Date | null } | { ok: false; error: string } {
  if (raw === undefined || raw === null || raw === "") {
    return { ok: true, value: null };
  }
  if (typeof raw !== "string") {
    return { ok: false, error: "Parameter since tidak valid (gunakan format ISO timestamp)." };
  }
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: null };
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return { ok: false, error: "Parameter since tidak valid (gunakan format ISO timestamp)." };
  }
  return { ok: true, value: parsed };
}

function normalizeStatus(raw: unknown): LmsAuditStatus {
  const s = typeof raw === "string" ? raw.trim().toUpperCase() : "";
  if (s === "ERROR" || s === "FAILED") return "ERROR";
  if (s === "WARNING" || s === "PENDING" || s === "EXPIRED") return "WARNING";
  return "SUCCESS";
}

function toSafeObject(raw: unknown): Record<string, unknown> | null {
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  return null;
}

function mapPaymentAuditStatus(status: string): { action: string; auditStatus: LmsAuditStatus } {
  const upper = status.trim().toUpperCase();
  if (upper === "PAID" || upper === "LUNAS") return { action: "PAYMENT_LUNAS", auditStatus: "SUCCESS" };
  if (upper === "DP" || upper === "PARTIAL") return { action: "PAYMENT_DP", auditStatus: "SUCCESS" };
  if (upper === "FAILED") return { action: "PAYMENT_FAILED", auditStatus: "ERROR" };
  if (upper === "EXPIRED") return { action: "PAYMENT_EXPIRED", auditStatus: "WARNING" };
  return { action: "PAYMENT_PENDING", auditStatus: "WARNING" };
}

export function createPrismaAuditLogsStore(prisma: PrismaClient): InternalAuditLogsStore {
  return {
    async listLogs({ since, limit }) {
      const perSourceLimit = Math.min(500, Math.max(limit, 50));

      const [payments, registrations, schools, mailAgendas, sppPayments, customSetting] = await Promise.all([
        prisma.pembayaranLangganan
          .findMany({
            where: since ? { OR: [{ updatedAt: { gte: since } }, { createdAt: { gte: since } }] } : undefined,
            include: { sekolah: { select: { nama: true, npsn: true } } },
            orderBy: { updatedAt: "desc" },
            take: perSourceLimit,
          })
          .catch(() => []),
        prisma.pendaftaranSekolah
          .findMany({
            where: since ? { OR: [{ ditinjauPada: { gte: since } }, { dibuatPada: { gte: since } }] } : undefined,
            include: {
              sekolah: { select: { nama: true, npsn: true } },
              ditinjauOleh: { select: { nama: true } },
            },
            orderBy: { dibuatPada: "desc" },
            take: perSourceLimit,
          })
          .catch(() => []),
        prisma.sekolah
          .findMany({
            where: since ? { OR: [{ updatedAt: { gte: since } }, { createdAt: { gte: since } }] } : undefined,
            select: {
              id: true,
              nama: true,
              npsn: true,
              slug: true,
              status: true,
              plan: true,
              expiresAt: true,
              createdAt: true,
              updatedAt: true,
            },
            orderBy: { updatedAt: "desc" },
            take: perSourceLimit,
          })
          .catch(() => []),
        prisma.agendaSurat
          .findMany({
            where: since ? { createdAt: { gte: since } } : undefined,
            include: { sekolah: { select: { nama: true, npsn: true } } },
            orderBy: { createdAt: "desc" },
            take: perSourceLimit,
          })
          .catch(() => []),
        prisma.pembayaranSpp
          .findMany({
            where: since ? { tanggalBayar: { gte: since } } : undefined,
            include: {
              sekolah: { select: { nama: true, npsn: true } },
              tagihan: { select: { judul: true } },
            },
            orderBy: { tanggalBayar: "desc" },
            take: perSourceLimit,
          })
          .catch(() => []),
        prisma.platformSetting
          .findUnique({
            where: { key: "lms_audit_events" },
            select: { value: true },
          })
          .catch(() => null),
      ]);

      const collected: LmsAuditLogItem[] = [];

      for (const p of payments) {
        const { action, auditStatus } = mapPaymentAuditStatus(p.status);
        const occurred = p.paidAt ?? p.updatedAt ?? p.createdAt;
        collected.push({
          eventId: `pkbm_lms_pay_${p.id}`,
          source: "pkbm-lms",
          action,
          actor: p.customerName?.trim() || "Admin Sekolah",
          entityType: "pembayaran_langganan",
          entityId: p.id,
          tenantName: p.sekolah?.nama ?? null,
          tenantNpsn: p.sekolah?.npsn ?? null,
          module: "LMS PKBM · Pembayaran Langganan",
          status: auditStatus,
          reason: p.resultCode ? `Kode hasil: ${p.resultCode}` : null,
          details: `${p.planLabel} (${p.provider}) · Order ${p.merchantOrderId} · Rp ${p.amount.toLocaleString("id-ID")} · Status ${p.status}`,
          beforeValue: null,
          afterValue: {
            merchantOrderId: p.merchantOrderId,
            reference: p.reference,
            provider: p.provider,
            plan: p.plan,
            amount: p.amount,
            paymentMethod: p.paymentMethod,
            status: p.status,
          },
          occurredAt: occurred.toISOString(),
        });
      }

      for (const r of registrations) {
        const occurred = r.ditinjauPada ?? r.dibuatPada;
        const action =
          r.status === "DISETUJUI"
            ? "TENANT_REGISTRATION_APPROVED"
            : r.status === "DITOLAK"
              ? "TENANT_REGISTRATION_REJECTED"
              : "TENANT_REGISTRATION_SUBMITTED";
        const auditStatus: LmsAuditStatus =
          r.status === "DITOLAK" ? "WARNING" : "SUCCESS";
        collected.push({
          eventId: `pkbm_lms_reg_${r.id}`,
          source: "pkbm-lms",
          action,
          actor: r.ditinjauOleh?.nama?.trim() || r.namaKontak?.trim() || "Pendaftar Lembaga",
          entityType: "pendaftaran_sekolah",
          entityId: r.id,
          tenantName: r.sekolah?.nama ?? r.namaSekolah,
          tenantNpsn: r.sekolah?.npsn ?? r.npsn ?? null,
          module: "LMS PKBM · Pendaftaran Tenant",
          status: auditStatus,
          reason: r.catatanTinjauan ?? null,
          details: `Pendaftaran ${r.namaSekolah} (Paket: ${r.paket || "-"}) · Status ${r.status}`,
          beforeValue: null,
          afterValue: {
            namaSekolah: r.namaSekolah,
            npsn: r.npsn,
            status: r.status,
            paket: r.paket,
            emailKontak: r.emailKontak,
          },
          occurredAt: occurred.toISOString(),
        });
      }

      for (const s of schools) {
        const occurred = s.updatedAt ?? s.createdAt;
        const isSuspended = s.status === "SUSPENDED";
        collected.push({
          eventId: `pkbm_lms_tenant_${s.id}`,
          source: "pkbm-lms",
          action: isSuspended ? "TENANT_SUSPENDED" : "TENANT_UPDATED",
          actor: "Sistem / Master Admin",
          entityType: "sekolah",
          entityId: s.id,
          tenantName: s.nama,
          tenantNpsn: s.npsn ?? null,
          module: "LMS PKBM · Manajemen Tenant",
          status: isSuspended ? "WARNING" : "SUCCESS",
          reason: null,
          details: `Tenant ${s.nama} (${s.slug}.pkbm.siput.id) · Status ${s.status} · Paket ${s.plan || "-"}`,
          beforeValue: null,
          afterValue: {
            slug: s.slug,
            status: s.status,
            plan: s.plan,
            expiresAt: s.expiresAt ? s.expiresAt.toISOString() : null,
          },
          occurredAt: occurred.toISOString(),
        });
      }

      for (const a of mailAgendas) {
        collected.push({
          eventId: `pkbm_lms_surat_${a.id}`,
          source: "pkbm-lms",
          action: "MAIL_AGENDA_RECORDED",
          actor: a.pengirim?.trim() || "Admin Tata Usaha",
          entityType: "agenda_surat",
          entityId: a.id,
          tenantName: a.sekolah?.nama ?? null,
          tenantNpsn: a.sekolah?.npsn ?? null,
          module: "LMS PKBM · Agenda Surat",
          status: "SUCCESS",
          reason: null,
          details: `Surat ${a.jenis} No. ${a.nomorSurat} — ${a.perihal}`,
          beforeValue: null,
          afterValue: {
            jenis: a.jenis,
            nomorSurat: a.nomorSurat,
            perihal: a.perihal,
            tujuan: a.tujuan,
          },
          occurredAt: a.createdAt.toISOString(),
        });
      }

      for (const spp of sppPayments) {
        collected.push({
          eventId: `pkbm_lms_spp_${spp.id}`,
          source: "pkbm-lms",
          action: "SPP_PAYMENT_RECORDED",
          actor: spp.penerima?.trim() || "Bendahara Sekolah",
          entityType: "pembayaran_spp",
          entityId: spp.id,
          tenantName: spp.sekolah?.nama ?? null,
          tenantNpsn: spp.sekolah?.npsn ?? null,
          module: "LMS PKBM · Keuangan SPP",
          status: "SUCCESS",
          reason: spp.catatan ?? null,
          details: `Pembayaran SPP ${spp.tagihan?.judul || "-"} (${spp.nomorKuitansi}) · Rp ${spp.jumlah.toLocaleString("id-ID")} (${spp.metode})`,
          beforeValue: null,
          afterValue: {
            nomorKuitansi: spp.nomorKuitansi,
            jumlah: spp.jumlah,
            metode: spp.metode,
            tagihan: spp.tagihan?.judul ?? null,
          },
          occurredAt: spp.tanggalBayar.toISOString(),
        });
      }

      if (customSetting?.value) {
        try {
          const parsed = JSON.parse(customSetting.value);
          if (Array.isArray(parsed)) {
            for (const raw of parsed) {
              if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
              const rec = raw as Record<string, unknown>;
              const rawId = typeof rec.id === "string" && rec.id.trim() ? rec.id.trim() : "";
              const rawEventId = typeof rec.eventId === "string" && rec.eventId.trim() ? rec.eventId.trim() : "";
              const eventId = rawEventId || (rawId ? `pkbm_lms_${rawId}` : "");
              const action = typeof rec.action === "string" && rec.action.trim() ? rec.action.trim().toUpperCase() : "";
              const occurredRaw = typeof rec.occurredAt === "string" ? new Date(rec.occurredAt) : new Date(NaN);
              if (!eventId || !action || Number.isNaN(occurredRaw.getTime())) continue;

              collected.push({
                eventId,
                source: "pkbm-lms",
                action,
                actor: typeof rec.actor === "string" && rec.actor.trim() ? rec.actor.trim() : "Admin LMS",
                entityType: typeof rec.entityType === "string" && rec.entityType.trim() ? rec.entityType.trim() : "lms_event",
                entityId: typeof rec.entityId === "string" && rec.entityId.trim() ? rec.entityId.trim() : rawId || eventId,
                tenantName: typeof rec.tenantName === "string" && rec.tenantName.trim() ? rec.tenantName.trim() : null,
                tenantNpsn: typeof rec.tenantNpsn === "string" && rec.tenantNpsn.trim() ? rec.tenantNpsn.trim() : null,
                module: typeof rec.module === "string" && rec.module.trim() ? rec.module.trim() : "LMS PKBM · Audit",
                status: normalizeStatus(rec.status),
                reason: typeof rec.reason === "string" && rec.reason.trim() ? rec.reason.trim() : null,
                details: typeof rec.details === "string" && rec.details.trim() ? rec.details.trim() : action,
                beforeValue: toSafeObject(rec.beforeValue),
                afterValue: toSafeObject(rec.afterValue),
                occurredAt: occurredRaw.toISOString(),
              });
            }
          }
        } catch {
          // ignore malformed custom JSON
        }
      }

      const sinceMs = since ? since.getTime() : null;
      const seen = new Set<string>();
      const filtered = collected
        .filter((item) => {
          if (seen.has(item.eventId)) return false;
          const ts = Date.parse(item.occurredAt);
          if (!Number.isFinite(ts)) return false;
          if (sinceMs !== null && ts < sinceMs) return false;
          seen.add(item.eventId);
          return true;
        })
        .sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt))
        .slice(0, limit);

      return filtered;
    },
  };
}

export function internalAuditLogsRoutes(prismaOrStore: PrismaClient | InternalAuditLogsStore) {
  const router = Router();
  const store: InternalAuditLogsStore =
    "listLogs" in prismaOrStore && typeof prismaOrStore.listLogs === "function"
      ? prismaOrStore
      : createPrismaAuditLogsStore(prismaOrStore as PrismaClient);

  router.get("/", async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");

    if (!isAuthorizedInternalAuditRequest(req)) {
      return res.status(401).json({
        success: false,
        error: "Otentikasi Bearer token / API key Master Admin tidak valid.",
      });
    }

    const sinceParsed = parseAuditSince(req.query.since);
    if (sinceParsed.ok === false) {
      return res.status(400).json({
        success: false,
        error: sinceParsed.error,
      });
    }

    const limit = parseAuditLimit(req.query.limit);

    try {
      const logs = await store.listLogs({ since: sinceParsed.value, limit });
      return res.status(200).json({
        success: true,
        source: "pkbm-lms",
        count: logs.length,
        logs,
      });
    } catch (error) {
      console.error("Gagal memuat GET /api/internal/audit-logs:", error);
      return res.status(503).json({
        success: false,
        error: "Log audit LMS belum dapat dimuat saat ini.",
      });
    }
  });

  return router;
}
