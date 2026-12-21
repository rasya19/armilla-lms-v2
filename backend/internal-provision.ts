import { createHash, timingSafeEqual } from "crypto";
import express, { Router } from "express";
import { Prisma, type PrismaClient } from "@prisma/client";
import { generateTemporaryPassword, hashPassword } from "./password.js";
import { parseRegistration, parseStructuredRegion } from "./school-registration.js";
import { toCleanPlanCode } from "./lms-plan-sync.js";
import type { TenantPlan } from "./plan-utils.js";
import { getGlobalTheme, isGlobalThemeKey, type GlobalThemeKey } from "./global-theme.js";
import { cloneMasterContentToSchool } from "./master-content-shared.js";
import { calculateTrialEndDate, TRIAL_DURATION_DAYS } from "./trial-utils.js";

type Status = "ACTIVE" | "SUSPENDED";
type ThemeKey = GlobalThemeKey;
type Provision = {
  institutionName: string;
  npsn: string;
  subdomain: string;
  adminName: string;
  adminEmail: string;
  adminPhone: string;
  plan: string;
  expiresAt: Date;
  isiKontenSiapPakai?: boolean;
  kabupatenKota?: string | null;
  provinceId?: string | null;
  provinceName?: string | null;
  regencyId?: string | null;
  regencyName?: string | null;
  districtId?: string | null;
  districtName?: string | null;
};
type ProvisionResult =
  | string
  | { tenantId: string; subdomain: string; idempotent?: boolean };
type PlanUpdate = { sekolahId?: string | null; npsn: string | null; slug: string | null; plan: TenantPlan };
type UpdatedTenantPlan = { id: string; nama: string; slug: string; npsn: string | null; plan: string | null };
export type InternalPaymentSyncInput = {
  npsn: string | null;
  slug: string | null;
  sekolahId?: string | null;
  reference: string;
  amount: number;
  status: "DP" | "LUNAS";
  method: string;
  plan?: TenantPlan;
  planLabel?: string;
  expiresAt?: Date | null;
  paidAt?: Date | null;
};
export type InternalPaymentSyncResult = {
  sekolahId: string;
  nama: string;
  npsn: string | null;
  slug: string;
  status: string;
  plan: string | null;
  expiresAt: string | null;
  paymentStatus: "DP" | "LUNAS";
  reference: string;
  idempotent: boolean;
};
export type InternalDeleteResult = {
  deleted: boolean;
  alreadyDeleted: boolean;
  sekolahId?: string;
  nama?: string;
  npsn?: string | null;
  slug?: string;
};
export type InternalTenantRecord = {
  id: string;
  tenantId: string;
  nama: string;
  institutionName: string;
  npsn: string | null;
  slug: string;
  subdomain: string;
  status: string;
  plan: string | null;
  planTier: TenantPlan;
  expiresAt: string | null;
  themeKey: string;
  adminName: string | null;
  adminEmail: string | null;
  adminPhone: string | null;
  kabupatenKota: string | null;
  provinceId?: string | null;
  provinceName?: string | null;
  regencyId?: string | null;
  regencyName?: string | null;
  districtId?: string | null;
  districtName?: string | null;
  totalSiswa: number;
  totalGuru: number;
  createdAt: string;
};
type InternalStore = {
  provision: (data: Provision, passwordHash: string) => Promise<ProvisionResult>;
  updateStatus: (
    npsn: string,
    status: Status,
    expiresAt: Date | null,
    rawSubscriptionStatus?: "ACTIVE" | "TRIAL" | "SUSPENDED" | "EXPIRED",
    target?: { sekolahId?: string | null; npsn?: string | null; slug?: string | null },
  ) => Promise<boolean>;
  getTheme: (npsn: string) => Promise<string | null>;
  updateTheme: (themeKey: ThemeKey, sekolahId: string | null, npsn?: string) => Promise<number>;
  updatePlan?: (data: PlanUpdate) => Promise<UpdatedTenantPlan | null>;
  recordPayment?: (data: InternalPaymentSyncInput) => Promise<InternalPaymentSyncResult | null>;
  deleteTenant?: (identifier: {
    sekolahId?: string | null;
    npsn?: string | null;
    slug?: string | null;
    email?: string | null;
  }) => Promise<InternalDeleteResult>;
  listTenants?: () => Promise<InternalTenantRecord[]>;
  seedMasterContent?: (sekolahId: string) => Promise<unknown>;
};

export function tenantSubscriptionStatusKey(sekolahId: string): string {
  return `tenant_subscription_status:${sekolahId}`;
}

export class ProvisionConflict extends Error {}

const DAY_MS = 24 * 60 * 60 * 1000;

function dateValue(value: unknown): Date | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const endOfDay = new Date(`${trimmed}T23:59:59.000Z`);
    if (Number.isNaN(endOfDay.getTime())) return null;
    return endOfDay.toISOString().startsWith(`${trimmed}T`) ? endOfDay : null;
  }
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(trimmed)) return null;
  const date = new Date(trimmed);
  if (Number.isNaN(date.getTime())) return null;
  const canonical = trimmed.includes(".") ? trimmed : trimmed.replace("Z", ".000Z");
  return date.toISOString() === canonical ? date : null;
}

export async function resolveUniqueSchoolSlug(
  checkExists: (candidate: string) => Promise<boolean>,
  preferredBase: string,
): Promise<string> {
  const base = preferredBase.trim().toLowerCase().slice(0, 63);
  if (!(await checkExists(base))) return base;
  for (let suffix = 1; suffix <= 999; suffix += 1) {
    const suffixStr = String(suffix);
    const trimmedBase = base.slice(0, Math.max(1, 63 - suffixStr.length));
    const candidate = `${trimmedBase}${suffixStr}`;
    if (!(await checkExists(candidate))) return candidate;
  }
  throw new ProvisionConflict("Subdomain sudah penuh digunakan.");
}

function provisionInput(body: unknown): Provision | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const input = body as Record<string, unknown>;
  const parsed = parseRegistration({
    namaSekolah: input.institutionName ?? input.schoolName ?? input.namaSekolah,
    npsn: input.npsn,
    namaKontak: input.adminName ?? input.namaKontak,
    emailKontak: input.adminEmail ?? input.emailKontak,
    teleponKontak: input.adminPhone ?? input.teleponKontak ?? "0800000000",
  });
  const expiresAt = dateValue(input.expiresAt);
  const rawSub = typeof input.subdomain === "string" ? input.subdomain : typeof input.slug === "string" ? input.slug : "";
  const rawPlan = typeof input.plan === "string" ? input.plan : typeof input.paket === "string" ? input.paket : "";
  if (!parsed || !parsed.npsn || !rawSub || !rawPlan || !expiresAt || expiresAt <= new Date()) return null;
  const subdomain = rawSub.trim().toLowerCase();
  const plan = rawPlan.trim();
  if (!/^[a-z0-9]{1,63}$/.test(subdomain) || subdomain === "www" || !plan || plan.length > 100) return null;
  const isiKontenSiapPakai = input.isiKontenSiapPakai === true || input.seedMasterContent === true;
  const structuredRegion = parseStructuredRegion(input);
  if (!structuredRegion) return null;
  const rawRegion = typeof input.region === "string" ? input.region.trim() : typeof input.wilayah === "string" ? input.wilayah.trim() : "";
  const kabupatenKota = structuredRegion.regencyName || (rawRegion ? rawRegion.slice(0, 120) : null);
  return {
    institutionName: parsed.namaSekolah,
    npsn: parsed.npsn,
    subdomain,
    adminName: parsed.namaKontak,
    adminEmail: parsed.emailKontak,
    adminPhone: parsed.teleponKontak,
    plan,
    expiresAt,
    isiKontenSiapPakai,
    kabupatenKota,
    ...structuredRegion,
  };
}

/**
 * Safely deletes a school tenant and ALL linked child rows (accounts, sessions,
 * registrations, payments, website settings, platform settings, academic data)
 * so the institution can cleanly re-register if there was a typo in email/data.
 */
export async function deleteSchoolTenantCompletely(
  prisma: PrismaClient,
  sekolahId: string,
  npsn?: string | null,
  email?: string | null,
): Promise<void> {
  const safeDelete = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && (error.code === "P2021" || error.code === "P2022")) {
        return;
      }
      throw error;
    }
  };

  await prisma.$transaction(async (tx) => {
    await safeDelete(() => tx.jawabanUjian.deleteMany({ where: { percobaan: { ujian: { sekolahId } } } }));
    await safeDelete(() => tx.percobaanUjian.deleteMany({ where: { ujian: { sekolahId } } }));
    await safeDelete(() => tx.opsiSoal.deleteMany({ where: { soal: { ujian: { sekolahId } } } }));
    await safeDelete(() => tx.soalUjian.deleteMany({ where: { ujian: { sekolahId } } }));
    await safeDelete(() => tx.ujian.deleteMany({ where: { sekolahId } }));

    await safeDelete(() => tx.pengumpulanTugas.deleteMany({ where: { tugas: { sekolahId } } }));
    await safeDelete(() => tx.tugas.deleteMany({ where: { sekolahId } }));
    await safeDelete(() => tx.materiAjar.deleteMany({ where: { sekolahId } }));
    await safeDelete(() => tx.berkas.deleteMany({ where: { sekolahId } }));

    await safeDelete(() => tx.presensi.deleteMany({ where: { sekolahId } }));
    await safeDelete(() => tx.agendaMengajar.deleteMany({ where: { sekolahId } }));
    await safeDelete(() => tx.jadwalPelajaran.deleteMany({ where: { sekolahId } }));
    await safeDelete(() => tx.catatanRaport.deleteMany({ where: { sekolahId } }));
    await safeDelete(() => tx.nilai.deleteMany({ where: { sekolahId } }));
    await safeDelete(() => tx.modulKesetaraan.deleteMany({ where: { sekolahId } }));

    await safeDelete(() => tx.balasanDiskusi.deleteMany({ where: { sekolahId } }));
    await safeDelete(() => tx.topikDiskusi.deleteMany({ where: { sekolahId } }));
    await safeDelete(() => tx.pembayaranSpp.deleteMany({ where: { sekolahId } }));
    await safeDelete(() => tx.tagihanSpp.deleteMany({ where: { sekolahId } }));
    await safeDelete(() => tx.alumniTracer.deleteMany({ where: { sekolahId } }));
    await safeDelete(() => tx.asetSarpras.deleteMany({ where: { sekolahId } }));
    await safeDelete(() => tx.instrumenSnp.deleteMany({ where: { sekolahId } }));
    await safeDelete(() => tx.cbtPengaturan.deleteMany({ where: { sekolahId } }));

    await safeDelete(() => tx.pPDB.deleteMany({ where: { sekolahId } }));
    await safeDelete(() => {
      const orConditions: Prisma.PendaftaranSekolahWhereInput[] = [{ sekolahId }];
      if (npsn) orConditions.push({ npsn });
      if (email) orConditions.push({ emailKontak: { equals: email, mode: "insensitive" } });
      return tx.pendaftaranSekolah.deleteMany({
        where: orConditions.length > 1 ? { OR: orConditions } : { sekolahId },
      });
    });

    await safeDelete(() => tx.sesiAkun.deleteMany({ where: { akun: { sekolahId } } }));
    await safeDelete(() => tx.akun.deleteMany({ where: { sekolahId } }));

    await safeDelete(() => tx.siswa.deleteMany({ where: { sekolahId } }));
    await safeDelete(() => tx.guru.deleteMany({ where: { sekolahId } }));
    await safeDelete(() => tx.kelas.deleteMany({ where: { sekolahId } }));
    await safeDelete(() => tx.mapel.deleteMany({ where: { sekolahId } }));
    await safeDelete(() => tx.tahunAjaran.deleteMany({ where: { sekolahId } }));

    await safeDelete(() => tx.agendaSurat.deleteMany({ where: { sekolahId } }));
    await safeDelete(() => tx.bukuTamu.deleteMany({ where: { sekolahId } }));
    await safeDelete(() => tx.pembayaranLangganan.deleteMany({ where: { sekolahId } }));
    await safeDelete(() => tx.learningModuleBank.deleteMany({ where: { schoolId: sekolahId, visibility: "PRIVATE" } }));
    await safeDelete(() => tx.websiteSettings.deleteMany({ where: { school_id: sekolahId } }));
    await safeDelete(() =>
      tx.platformSetting.deleteMany({
        where: {
          OR: [
            { key: `school_notifications:${sekolahId}` },
            { key: `school_push_subs:${sekolahId}` },
            { key: `kop_surat:${sekolahId}` },
            { key: { endsWith: `:${sekolahId}` } },
          ],
        },
      }),
    );

    await tx.sekolah.delete({ where: { id: sekolahId } });
  });
}

async function findSchoolByTarget(
  prisma: PrismaClient,
  target: { sekolahId?: string | null; npsn?: string | null; slug?: string | null; email?: string | null },
) {
  const select = {
    id: true,
    nama: true,
    slug: true,
    npsn: true,
    plan: true,
    status: true,
    expiresAt: true,
  } as const;
  const direct =
    (target.sekolahId ? await prisma.sekolah.findUnique({ where: { id: target.sekolahId }, select }) : null) ??
    (target.npsn ? await prisma.sekolah.findUnique({ where: { npsn: target.npsn }, select }) : null) ??
    (target.npsn
      ? await prisma.sekolah.findFirst({ where: { npsn: { equals: target.npsn, mode: "insensitive" } }, select })
      : null) ??
    (target.slug ? await prisma.sekolah.findUnique({ where: { slug: target.slug }, select }) : null) ??
    (target.slug
      ? await prisma.sekolah.findFirst({ where: { slug: { equals: target.slug, mode: "insensitive" } }, select })
      : null);
  if (direct || !target.email) return direct;

  const cleanEmail = target.email.trim().toLowerCase();
  if (!cleanEmail) return null;

  const akunMatch = await prisma.akun.findFirst({
    where: {
      email: { equals: cleanEmail, mode: "insensitive" },
      sekolahId: { not: null },
    },
    select: { sekolahId: true },
  });
  if (akunMatch?.sekolahId) {
    const byAkun = await prisma.sekolah.findUnique({ where: { id: akunMatch.sekolahId }, select });
    if (byAkun) return byAkun;
  }

  const pendaftaranMatch = await prisma.pendaftaranSekolah.findFirst({
    where: {
      emailKontak: { equals: cleanEmail, mode: "insensitive" },
      sekolahId: { not: null },
    },
    select: { sekolahId: true },
  });
  if (pendaftaranMatch?.sekolahId) {
    return prisma.sekolah.findUnique({ where: { id: pendaftaranMatch.sekolahId }, select });
  }

  return null;
}

export function prismaInternalStore(prisma: PrismaClient): InternalStore {
  return {
    async provision(data, passwordHash) {
      try {
        const globalTheme = await getGlobalTheme(prisma);
        return await prisma.$transaction(async (tx) => {
          const existingByNpsn = await tx.sekolah.findUnique({
            where: { npsn: data.npsn },
            select: {
              id: true,
              slug: true,
              akun: { where: { peran: "ADMIN" }, select: { email: true }, take: 5 },
            },
          });

          if (existingByNpsn) {
            const sameAdmin = existingByNpsn.akun.some(
              (a) => (a.email ?? "").trim().toLowerCase() === data.adminEmail.trim().toLowerCase(),
            );
            if (sameAdmin) {
              // Idempotent retry from Master Admin
              const cleanPlan = toCleanPlanCode(data.plan) ?? data.plan;
              await tx.sekolah.update({
                where: { id: existingByNpsn.id },
                data: {
                  status: "ACTIVE",
                  expiresAt: data.expiresAt,
                  plan: cleanPlan,
                  ...(data.kabupatenKota ? { kabupatenKota: data.kabupatenKota } : {}),
                  ...(data.provinceId ? { provinceId: data.provinceId } : {}),
                  ...(data.provinceName ? { provinceName: data.provinceName } : {}),
                  ...(data.regencyId ? { regencyId: data.regencyId } : {}),
                  ...(data.regencyName ? { regencyName: data.regencyName } : {}),
                  ...(data.districtId ? { districtId: data.districtId } : {}),
                  ...(data.districtName ? { districtName: data.districtName } : {}),
                },
              });
              return { tenantId: existingByNpsn.id, subdomain: existingByNpsn.slug, idempotent: true };
            }
            throw new ProvisionConflict("NPSN sudah terdaftar.");
          }

          const dupEmail = await tx.akun.findUnique({ where: { email: data.adminEmail }, select: { id: true } });
          if (dupEmail) throw new ProvisionConflict("Email admin sudah terdaftar.");

          const resolvedSlug = await resolveUniqueSchoolSlug(
            async (candidate) =>
              Boolean(await tx.sekolah.findUnique({ where: { slug: candidate }, select: { id: true } })),
            data.subdomain,
          );

          const cleanPlan = toCleanPlanCode(data.plan) ?? data.plan;
          const school = await tx.sekolah.create({
            data: {
              nama: data.institutionName,
              npsn: data.npsn,
              slug: resolvedSlug,
              status: "ACTIVE",
              expiresAt: data.expiresAt,
              plan: cleanPlan,
              adminPhone: data.adminPhone,
              themeKey: globalTheme,
              ...(data.kabupatenKota ? { kabupatenKota: data.kabupatenKota } : {}),
              ...(data.provinceId ? { provinceId: data.provinceId } : {}),
              ...(data.provinceName ? { provinceName: data.provinceName } : {}),
              ...(data.regencyId ? { regencyId: data.regencyId } : {}),
              ...(data.regencyName ? { regencyName: data.regencyName } : {}),
              ...(data.districtId ? { districtId: data.districtId } : {}),
              ...(data.districtName ? { districtName: data.districtName } : {}),
            },
          });
          await tx.akun.create({
            data: {
              sekolahId: school.id,
              nama: data.adminName,
              email: data.adminEmail,
              passwordHash,
              peran: "ADMIN",
            },
          });
          await tx.pendaftaranSekolah.updateMany({
            where: { npsn: data.npsn, status: "MENUNGGU", sekolahId: null },
            data: {
              sekolahId: school.id,
              status: "DISETUJUI",
              catatanTinjauan: "Disetujui melalui Rasyatech Admin.",
              ditinjauPada: new Date(),
            },
          });
          return { tenantId: school.id, subdomain: resolvedSlug };
        });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          const target = String(error.meta?.target ?? "");
          if (target.includes("npsn")) throw new ProvisionConflict("NPSN sudah terdaftar.");
          if (target.includes("slug")) throw new ProvisionConflict("Subdomain sudah terdaftar.");
          if (target.includes("email")) throw new ProvisionConflict("Email admin sudah terdaftar.");
          throw new ProvisionConflict("NPSN, subdomain, atau email admin sudah terdaftar.");
        }
        throw error;
      }
    },
    async updateStatus(npsn, status, expiresAt, rawSubscriptionStatus, target) {
      const school = await findSchoolByTarget(prisma, {
        sekolahId: target?.sekolahId ?? null,
        npsn: target?.npsn ?? (npsn || null),
        slug: target?.slug ?? null,
      });
      if (!school) return false;

      const resolvedSubStatus = rawSubscriptionStatus ?? status;
      const now = new Date();
      const maxTrialWindowMs = (TRIAL_DURATION_DAYS + 7) * DAY_MS;
      const resolvedExpiresAt =
        resolvedSubStatus === "TRIAL"
          ? expiresAt &&
            expiresAt.getTime() > now.getTime() &&
            expiresAt.getTime() - now.getTime() <= maxTrialWindowMs
            ? expiresAt
            : calculateTrialEndDate(now, TRIAL_DURATION_DAYS)
          : (expiresAt ?? school.expiresAt);

      return prisma.$transaction(async (tx) => {
        await tx.sekolah.update({
          where: { id: school.id },
          data: {
            status,
            ...(resolvedExpiresAt !== undefined ? { expiresAt: resolvedExpiresAt } : {}),
          },
        });
        await tx.platformSetting.upsert({
          where: { key: tenantSubscriptionStatusKey(school.id) },
          create: { key: tenantSubscriptionStatusKey(school.id), value: resolvedSubStatus },
          update: { value: resolvedSubStatus },
        });
        if (status === "SUSPENDED") {
          await tx.sesiAkun.updateMany({
            where: { akun: { sekolahId: school.id }, revokedAt: null },
            data: { revokedAt: new Date() },
          });
        }
        return true;
      });
    },
    async getTheme(npsn) {
      const school = await prisma.sekolah.findUnique({ where: { npsn }, select: { themeKey: true } });
      return school?.themeKey ?? null;
    },
    async updateTheme(themeKey, sekolahId, npsn) {
      const where = sekolahId
        ? { id: sekolahId }
        : npsn
          ? { npsn }
          : {
              status: "ACTIVE" as const,
              OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
            };
      const result = await prisma.sekolah.updateMany({ where, data: { themeKey } });
      return result.count;
    },
    async updatePlan({ sekolahId, npsn, slug, plan }) {
      const school = await findSchoolByTarget(prisma, { sekolahId, npsn, slug });
      if (!school) return null;
      return prisma.sekolah.update({
        where: { id: school.id },
        data: { plan },
        select: { id: true, nama: true, slug: true, npsn: true, plan: true },
      });
    },
    async recordPayment(input) {
      const school = await findSchoolByTarget(prisma, {
        sekolahId: input.sekolahId,
        npsn: input.npsn,
        slug: input.slug,
      });
      if (!school) return null;

      const merchantOrderId = input.reference.trim().slice(0, 120);
      const existingPayment = await prisma.pembayaranLangganan.findUnique({
        where: { merchantOrderId },
        select: { id: true, status: true },
      });

      const resolvedPlan: TenantPlan = input.plan ?? toCleanPlanCode(school.plan) ?? "pro";
      const planLabel =
        input.planLabel?.trim() ||
        (resolvedPlan === "basic"
          ? "Paket Basic (12 Bulan)"
          : resolvedPlan === "reguler"
            ? "Paket Reguler (12 Bulan)"
            : "Paket Pro (12 Bulan)");
      const dbPaymentStatus = input.status === "LUNAS" ? "PAID" : "PENDING";
      const paidAt = input.paidAt ?? new Date();

      let nextExpiresAt = input.expiresAt ?? school.expiresAt;
      if (input.status === "LUNAS" && !input.expiresAt) {
        const baseTime =
          school.expiresAt && school.expiresAt.getTime() > Date.now()
            ? school.expiresAt.getTime()
            : Date.now();
        nextExpiresAt = new Date(baseTime + 365 * DAY_MS);
      }

      const idempotent = Boolean(existingPayment && existingPayment.status === dbPaymentStatus);

      await prisma.$transaction(async (tx) => {
        if (existingPayment) {
          await tx.pembayaranLangganan.update({
            where: { merchantOrderId },
            data: {
              amount: Math.round(input.amount),
              plan: resolvedPlan,
              planLabel,
              paymentMethod: input.method,
              status: dbPaymentStatus,
              paidAt: input.status === "LUNAS" ? paidAt : null,
            },
          });
        } else {
          await tx.pembayaranLangganan.create({
            data: {
              sekolahId: school.id,
              merchantOrderId,
              reference: merchantOrderId,
              provider: "master_admin",
              environment: "production",
              plan: resolvedPlan,
              planLabel,
              amount: Math.round(input.amount),
              paymentMethod: input.method,
              status: dbPaymentStatus,
              paidAt: input.status === "LUNAS" ? paidAt : null,
            },
          });
        }

        if (input.status === "LUNAS" || input.expiresAt || input.plan) {
          await tx.sekolah.update({
            where: { id: school.id },
            data: {
              status: "ACTIVE",
              plan: resolvedPlan,
              ...(nextExpiresAt ? { expiresAt: nextExpiresAt } : {}),
            },
          });
        }
      });

      return {
        sekolahId: school.id,
        nama: school.nama,
        npsn: school.npsn,
        slug: school.slug,
        status: "ACTIVE",
        plan: resolvedPlan,
        expiresAt: nextExpiresAt ? nextExpiresAt.toISOString() : null,
        paymentStatus: input.status,
        reference: merchantOrderId,
        idempotent,
      };
    },
    async deleteTenant(identifier) {
      const school = await findSchoolByTarget(prisma, identifier);
      if (!school) {
        // Also clean up any stray PendaftaranSekolah rows matching NPSN or email so re-registration isn't blocked
        if (identifier.npsn) {
          await prisma.pendaftaranSekolah
            .deleteMany({ where: { npsn: identifier.npsn, sekolahId: null } })
            .catch(() => undefined);
        }
        if (identifier.email) {
          await prisma.pendaftaranSekolah
            .deleteMany({
              where: {
                emailKontak: { equals: identifier.email, mode: "insensitive" },
                sekolahId: null,
              },
            })
            .catch(() => undefined);
        }
        return { deleted: false, alreadyDeleted: true };
      }
      await deleteSchoolTenantCompletely(prisma, school.id, school.npsn, identifier.email);
      return {
        deleted: true,
        alreadyDeleted: false,
        sekolahId: school.id,
        nama: school.nama,
        npsn: school.npsn,
        slug: school.slug,
      };
    },
    async listTenants() {
      const schools = await prisma.sekolah.findMany({
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        take: 1000,
        select: {
          id: true,
          nama: true,
          npsn: true,
          slug: true,
          status: true,
          plan: true,
          expiresAt: true,
          themeKey: true,
          adminPhone: true,
          kabupatenKota: true,
          provinceId: true,
          provinceName: true,
          regencyId: true,
          regencyName: true,
          districtId: true,
          districtName: true,
          createdAt: true,
          akun: {
            where: { peran: "ADMIN" },
            select: { nama: true, email: true },
            orderBy: { createdAt: "asc" },
            take: 1,
          },
          _count: {
            select: { siswa: true, guru: true },
          },
        },
      });
      return schools.map((school) => ({
        id: school.id,
        tenantId: school.id,
        nama: school.nama,
        institutionName: school.nama,
        npsn: school.npsn,
        slug: school.slug,
        subdomain: school.slug,
        status: school.status,
        plan: school.plan,
        planTier: toCleanPlanCode(school.plan) ?? "basic",
        expiresAt: school.expiresAt ? school.expiresAt.toISOString() : null,
        themeKey: school.themeKey,
        adminName: school.akun[0]?.nama ?? null,
        adminEmail: school.akun[0]?.email ?? null,
        adminPhone: school.adminPhone ?? null,
        kabupatenKota: school.kabupatenKota ?? null,
        provinceId: school.provinceId ?? null,
        provinceName: school.provinceName ?? null,
        regencyId: school.regencyId ?? null,
        regencyName: school.regencyName ?? null,
        districtId: school.districtId ?? null,
        districtName: school.districtName ?? null,
        totalSiswa: school._count.siswa,
        totalGuru: school._count.guru,
        createdAt: school.createdAt.toISOString(),
      }));
    },
    async seedMasterContent(sekolahId) {
      return cloneMasterContentToSchool(prisma, { sekolahId, copyAll: true });
    },
  };
}

export function internalProvisionRouter(store: InternalStore, settings: { secret: () => string | undefined }) {
  const router = Router();
  router.use((req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    const secret = settings.secret()?.trim() ?? "";
    const bearerMatch = /^Bearer\s+([^\s]+)$/i.exec((req.get("authorization") ?? "").trim());
    const candidateTokens = [
      bearerMatch?.[1] ?? "",
      req.get("x-rasyatech-master-key")?.trim() ?? "",
      req.get("x-master-provision-secret")?.trim() ?? "",
    ].filter((token) => token.length > 0);
    const expected = createHash("sha256").update(secret).digest();
    const authorized =
      secret.length > 0 &&
      candidateTokens.some((token) => {
        const actual = createHash("sha256").update(token).digest();
        return timingSafeEqual(actual, expected);
      });
    if (!authorized) {
      return res.status(401).json({ error: "Unauthorized." });
    }
    if (req.get("origin") || req.get("sec-fetch-site")) {
      return res.status(403).json({ error: "Endpoint hanya menerima permintaan antar-server." });
    }
    return next();
  });
  router.use(express.json({ limit: "32kb" }));
  router.get("/health", (_req, res) => res.json({ success: true }));
  router.get("/tenants", async (req, res) => {
    if (!store.listTenants) {
      return res.status(503).json({ error: "Daftar tenant belum tersedia." });
    }
    try {
      let tenants = await store.listTenants();
      const statusFilter = typeof req.query.status === "string" ? req.query.status.trim().toUpperCase() : "";
      const npsnFilter = typeof req.query.npsn === "string" ? req.query.npsn.trim().toUpperCase() : "";
      const slugFilter = typeof req.query.slug === "string" ? req.query.slug.trim().toLowerCase() : "";
      if (statusFilter) {
        tenants = tenants.filter((t) => t.status.toUpperCase() === statusFilter);
      }
      if (npsnFilter) {
        tenants = tenants.filter((t) => (t.npsn ?? "").toUpperCase() === npsnFilter);
      }
      if (slugFilter) {
        tenants = tenants.filter((t) => t.slug.toLowerCase() === slugFilter);
      }
      return res.json({ success: true, tenants });
    } catch (error) {
      console.error("Gagal memuat daftar tenant internal:", error);
      return res.status(503).json({ error: "Daftar tenant belum dapat dimuat." });
    }
  });
  router.get("/tenant-theme/capabilities", (_req, res) => res.json({ success: true, bulkScope: "active-unexpired" }));
  router.get("/tenant-theme", async (req, res) => {
    const npsn = req.query.npsn;
    if (typeof npsn !== "string" || !/^(?:\d{8}|[PK]\d{7})$/.test(npsn)) return res.status(400).json({ error: "NPSN tidak valid." });
    try {
      const themeKey = await store.getTheme(npsn);
      if (themeKey === null) return res.status(404).json({ error: "Sekolah tidak ditemukan." });
      return res.json({ success: true, themeKey });
    } catch (error) {
      console.error("Gagal membaca tema tenant:", error);
      return res.status(503).json({ error: "Tema tenant belum dapat dibaca." });
    }
  });
  router.patch("/tenant-theme", async (req, res) => {
    const body: unknown = req.body;
    if (!body || typeof body !== "object" || Array.isArray(body)) return res.status(400).json({ error: "Permintaan tema tidak valid." });
    const input = body as Record<string, unknown>;
    const themeKey = input.themeKey;
    if (themeKey === undefined && isPlanUpdateRequest(input)) {
      return handlePlanUpdate(req, res);
    }
    const rawPlanInTheme = input.planTier ?? input.plan ?? input.paket ?? input.tier ?? input.planCode;
    const cleanPlanInTheme = rawPlanInTheme !== undefined ? toCleanPlanCode(rawPlanInTheme) : null;
    if (rawPlanInTheme !== undefined && !cleanPlanInTheme) {
      return res.status(400).json({ error: "Kode paket tidak valid. Gunakan basic, reguler, atau pro." });
    }
    const id = input.sekolahId;
    const npsn = input.npsn;
    const all = input.applyToAll;
    const validId = typeof id === "string" && id.length > 0 && id.length <= 100 && id === id.trim();
    const validNpsn = typeof npsn === "string" && /^(?:\d{8}|[PK]\d{7})$/.test(npsn);
    if (
      !isGlobalThemeKey(themeKey) ||
      !(
        (all === true && id === undefined && npsn === undefined) ||
        (all === undefined && ((validId && npsn === undefined) || (id === undefined && validNpsn)))
      )
    ) {
      return res.status(400).json({ error: "Tema atau target sekolah tidak valid." });
    }
    try {
      const count = await store.updateTheme(themeKey, validId ? id : null, validNpsn ? npsn : undefined);
      if (all !== true && count === 0) return res.status(404).json({ error: "Sekolah tidak ditemukan." });
      if (cleanPlanInTheme && store.updatePlan) {
        const parsedPlan = parsePlanUpdate(input);
        if (!("error" in parsedPlan)) {
          await store.updatePlan(parsedPlan);
        }
      }
      return res.json({
        success: true,
        updated: count,
        ...(cleanPlanInTheme ? { plan: cleanPlanInTheme, planTier: cleanPlanInTheme } : {}),
      });
    } catch (error) {
      console.error("Gagal memperbarui tema tenant:", error);
      return res.status(503).json({ error: "Tema tenant belum dapat diperbarui." });
    }
  });

  function extractSubdomainSlug(raw: string): string | null {
    let candidate = raw.trim().toLowerCase();
    if (!candidate) return null;
    if (/^https?:\/\//.test(candidate)) {
      try {
        candidate = new URL(candidate).hostname.toLowerCase();
      } catch {
        return null;
      }
    }
    if (candidate.includes(".")) {
      candidate = candidate.split(".")[0] ?? "";
    }
    return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(candidate) && candidate !== "www" ? candidate : null;
  }

  function parsePlanUpdate(body: unknown, paramNpsn?: string): PlanUpdate | { error: string } {
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return { error: "Data perubahan paket tidak valid." };
    }
    const input = body as Record<string, unknown>;
    const cleanPlan = toCleanPlanCode(input.planTier ?? input.plan ?? input.paket ?? input.tier ?? input.planCode);
    if (!cleanPlan) {
      return { error: "Kode paket tidak valid. Gunakan basic, reguler, atau pro." };
    }
    const rawId =
      typeof input.sekolahId === "string"
        ? input.sekolahId
        : typeof input.tenantId === "string"
          ? input.tenantId
          : typeof input.id === "string"
            ? input.id
            : "";
    const trimmedId = rawId.trim();
    const sekolahId = trimmedId && trimmedId.length <= 100 ? trimmedId : null;
    const rawNpsn = typeof paramNpsn === "string" ? paramNpsn : typeof input.npsn === "string" ? input.npsn : "";
    const trimmedNpsn = rawNpsn.trim().toUpperCase();
    const npsn = trimmedNpsn ? (/^(?:\d{8}|[PK]\d{7})$/.test(trimmedNpsn) ? trimmedNpsn : null) : null;
    if (trimmedNpsn && !npsn) {
      return { error: "Format NPSN tidak valid." };
    }
    const rawSlug = typeof input.slug === "string" ? input.slug : typeof input.subdomain === "string" ? input.subdomain : "";
    const trimmedSlug = rawSlug.trim().toLowerCase();
    const slug = trimmedSlug ? extractSubdomainSlug(trimmedSlug) : null;
    if (trimmedSlug && !slug) {
      return { error: "Format slug/subdomain tidak valid." };
    }
    if (!sekolahId && !npsn && !slug) {
      return { error: "NPSN, slug, atau ID sekolah wajib disertakan untuk pembaruan paket." };
    }
    return { ...(sekolahId ? { sekolahId } : {}), npsn, slug, plan: cleanPlan };
  }

  function isPlanUpdateRequest(body: unknown): boolean {
    if (!body || typeof body !== "object" || Array.isArray(body)) return false;
    const input = body as Record<string, unknown>;
    const action = typeof input.action === "string" ? input.action.trim().toLowerCase() : "";
    const type = typeof input.type === "string" ? input.type.trim().toLowerCase() : "";
    const mode = typeof input.mode === "string" ? input.mode.trim().toLowerCase() : "";
    if (
      ["update-plan", "update_plan", "update", "sync-plan", "sync_plan", "upgrade"].includes(action) ||
      ["update-plan", "update_plan", "plan-update", "sync-plan"].includes(type) ||
      ["update", "update-plan"].includes(mode)
    ) {
      return true;
    }
    const hasPlan = "planTier" in input || "plan" in input || "paket" in input || "tier" in input || "planCode" in input;
    const hasTarget = "npsn" in input || "slug" in input || "subdomain" in input || "sekolahId" in input || "tenantId" in input;
    const hasCreationFields = "institutionName" in input || "adminEmail" in input || "expiresAt" in input;
    return hasPlan && hasTarget && !hasCreationFields;
  }

  function resolveAppDomain(): string {
    if (process.env.APP_ORIGIN) {
      try {
        return new URL(process.env.APP_ORIGIN).hostname.toLowerCase().replace(/^www\./, "");
      } catch {
        // fallback below
      }
    }
    return "pkbm.siput.id";
  }

  function normalizeIncomingSubStatus(rawStatus: unknown): "ACTIVE" | "TRIAL" | "SUSPENDED" | "EXPIRED" | null {
    const raw = typeof rawStatus === "string" ? rawStatus.trim().toUpperCase() : "";
    if (raw === "ACTIVE" || raw === "TRIAL" || raw === "SUSPENDED" || raw === "EXPIRED") {
      return raw;
    }
    if (raw === "INACTIVE" || raw === "PENDING") {
      return "SUSPENDED";
    }
    return null;
  }

  async function handlePlanUpdate(req: express.Request, res: express.Response, paramNpsn?: string) {
    if (!store.updatePlan) {
      return res.status(503).json({ error: "Pembaruan paket belum tersedia." });
    }
    const parsed = parsePlanUpdate(req.body, paramNpsn);
    if ("error" in parsed) {
      return res.status(400).json({ error: parsed.error });
    }
    try {
      const updated = await store.updatePlan(parsed);
      if (!updated) {
        return res.status(404).json({ error: "Tenant tidak ditemukan di LMS." });
      }
      // Jika payload webhook juga menyertakan status (mis. TRIAL/ACTIVE/SUSPENDED) atau expiresAt, ikut perbarui sekaligus!
      const normalizedRawStatus = normalizeIncomingSubStatus(req.body?.status);
      const parsedExpires = req.body?.expiresAt ? dateValue(req.body.expiresAt) : null;
      if (normalizedRawStatus) {
        const dbStatus: Status =
          normalizedRawStatus === "ACTIVE" || normalizedRawStatus === "TRIAL" ? "ACTIVE" : "SUSPENDED";
        await store.updateStatus(
          updated.npsn ?? parsed.npsn ?? "",
          dbStatus,
          parsedExpires,
          normalizedRawStatus,
          { sekolahId: updated.id, npsn: updated.npsn, slug: updated.slug },
        );
      }
      return res.json({
        success: true,
        updated: 1,
        plan: parsed.plan,
        planTier: parsed.plan,
        ...(normalizedRawStatus ? { status: normalizedRawStatus } : {}),
        ...(parsedExpires ? { expiresAt: parsedExpires.toISOString() } : {}),
        sekolah: updated,
        message: `Paket tenant ${updated.nama} berhasil diperbarui ke ${parsed.plan}.`,
      });
    } catch (error) {
      console.error("Gagal memperbarui paket tenant:", error);
      return res.status(503).json({ error: "Paket tenant belum dapat diperbarui." });
    }
  }

  async function handleStatusUpdate(req: express.Request, res: express.Response) {
    const rawParam = typeof req.params.npsn === "string" ? req.params.npsn.trim() : "";
    const body = (req.body && typeof req.body === "object" && !Array.isArray(req.body)
      ? req.body
      : {}) as Record<string, unknown>;
    const isParamNpsn = /^(?:\d{8}|[PK]\d{7})$/i.test(rawParam);
    const isParamUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawParam);

    const rawNpsn = isParamNpsn
      ? rawParam.toUpperCase()
      : typeof body.npsn === "string" && /^(?:\d{8}|[PK]\d{7})$/i.test(body.npsn.trim())
        ? body.npsn.trim().toUpperCase()
        : "";
    const sekolahId = isParamUuid
      ? rawParam
      : typeof body.sekolahId === "string" && body.sekolahId.trim()
        ? body.sekolahId.trim()
        : typeof body.tenantId === "string" && body.tenantId.trim()
          ? body.tenantId.trim()
          : null;
    const slug =
      (!isParamNpsn && !isParamUuid && rawParam ? extractSubdomainSlug(rawParam) : null) ??
      (typeof body.slug === "string" ? extractSubdomainSlug(body.slug) : null) ??
      (typeof body.subdomain === "string" ? extractSubdomainSlug(body.subdomain) : null);

    const normalizedRawStatus = normalizeIncomingSubStatus(body.status);
    const expiresAt = body.expiresAt ? dateValue(body.expiresAt) : null;
    const dbStatus: Status | null =
      normalizedRawStatus === "ACTIVE" || normalizedRawStatus === "TRIAL"
        ? "ACTIVE"
        : normalizedRawStatus === "SUSPENDED" || normalizedRawStatus === "EXPIRED"
          ? "SUSPENDED"
          : null;

    if (
      (!rawNpsn && !sekolahId && !slug) ||
      !dbStatus ||
      !normalizedRawStatus ||
      (body.expiresAt !== undefined && body.expiresAt !== null && body.expiresAt !== "" && !expiresAt) ||
      (normalizedRawStatus === "ACTIVE" && expiresAt !== null && expiresAt <= new Date())
    ) {
      return res.status(400).json({ error: "NPSN/slug, status, atau expiresAt UTC tidak valid." });
    }
    const rawPlanInput = body.plan ?? body.planTier ?? body.paket ?? body.tier ?? body.planCode;
    const cleanPlan = rawPlanInput !== undefined ? toCleanPlanCode(rawPlanInput) : undefined;
    if (rawPlanInput !== undefined && !cleanPlan) {
      return res.status(400).json({ error: "Kode paket tidak valid. Gunakan basic, reguler, atau pro." });
    }
    try {
      const ok = await store.updateStatus(rawNpsn, dbStatus, expiresAt, normalizedRawStatus, {
        sekolahId,
        npsn: rawNpsn || null,
        slug,
      });
      if (!ok) {
        return res.status(404).json({ error: "Tenant tidak ditemukan." });
      }
      if (cleanPlan && store.updatePlan) {
        await store.updatePlan({ sekolahId, npsn: rawNpsn || null, slug, plan: cleanPlan });
      }
      return res.json({
        success: true,
        status: normalizedRawStatus,
        ...(expiresAt ? { expiresAt: expiresAt.toISOString() } : {}),
        ...(cleanPlan ? { plan: cleanPlan } : {}),
      });
    } catch (error) {
      console.error("Gagal memperbarui status tenant:", error);
      return res.status(503).json({ error: "Status tenant belum dapat diperbarui." });
    }
  }

  async function handlePaymentSync(req: express.Request, res: express.Response, paramNpsn?: string) {
    if (!store.recordPayment) {
      return res.status(503).json({ error: "Sinkronisasi pembayaran belum tersedia." });
    }
    const body = (req.body && typeof req.body === "object" && !Array.isArray(req.body)
      ? req.body
      : {}) as Record<string, unknown>;
    const rawNpsn = typeof paramNpsn === "string" ? paramNpsn : typeof body.npsn === "string" ? body.npsn : "";
    const trimmedNpsn = rawNpsn.trim().toUpperCase();
    const npsn = trimmedNpsn && /^(?:\d{8}|[PK]\d{7})$/.test(trimmedNpsn) ? trimmedNpsn : null;
    const rawSlug = typeof body.slug === "string" ? body.slug : typeof body.subdomain === "string" ? body.subdomain : "";
    const slug = rawSlug ? extractSubdomainSlug(rawSlug) : null;
    const sekolahId =
      typeof body.sekolahId === "string" && body.sekolahId.trim()
        ? body.sekolahId.trim()
        : typeof body.tenantId === "string" && body.tenantId.trim()
          ? body.tenantId.trim()
          : null;

    if (!npsn && !slug && !sekolahId) {
      return res.status(400).json({ error: "NPSN, slug, atau ID sekolah wajib diisi." });
    }

    const reference =
      typeof body.reference === "string" && body.reference.trim()
        ? body.reference.trim()
        : typeof body.invoiceNumber === "string" && body.invoiceNumber.trim()
          ? body.invoiceNumber.trim()
          : typeof body.orderId === "string" && body.orderId.trim()
            ? body.orderId.trim()
            : "";
    const amount = Number(body.amount);
    const rawStatus = typeof body.status === "string" ? body.status.trim().toUpperCase() : "LUNAS";
    const status: "DP" | "LUNAS" | null =
      rawStatus === "LUNAS" || rawStatus === "PAID"
        ? "LUNAS"
        : rawStatus === "DP" || rawStatus === "PARTIAL"
          ? "DP"
          : null;

    if (!reference || !Number.isFinite(amount) || amount <= 0 || !status) {
      return res.status(400).json({ error: "Referensi, nominal (>0), dan status pembayaran (DP/LUNAS) wajib valid." });
    }

    const rawPlan = body.plan ?? body.planTier ?? body.paket ?? body.tier;
    const cleanPlan = rawPlan !== undefined ? (toCleanPlanCode(rawPlan) ?? undefined) : undefined;
    const expiresAt = body.expiresAt ? dateValue(body.expiresAt) : null;
    const paidAt = body.paidAt ? dateValue(body.paidAt) : body.date ? dateValue(body.date) : null;
    const method = typeof body.method === "string" && body.method.trim() ? body.method.trim().slice(0, 80) : "Transfer Bank";
    const planLabel = typeof body.planLabel === "string" && body.planLabel.trim() ? body.planLabel.trim().slice(0, 120) : undefined;

    try {
      const result = await store.recordPayment({
        npsn,
        slug,
        sekolahId,
        reference,
        amount,
        status,
        method,
        plan: cleanPlan,
        planLabel,
        expiresAt,
        paidAt,
      });
      if (!result) {
        return res.status(404).json({ error: "Tenant tidak ditemukan di LMS." });
      }
      return res.status(result.idempotent ? 200 : 201).json({
        success: true,
        ...result,
      });
    } catch (error) {
      console.error("Gagal menyinkronkan pembayaran tenant:", error);
      return res.status(503).json({ error: "Pembayaran tenant belum dapat dicatat." });
    }
  }

  async function handleDeleteTenant(req: express.Request, res: express.Response, paramIdentifier?: string) {
    if (!store.deleteTenant) {
      return res.status(503).json({ error: "Penghapusan tenant belum tersedia." });
    }
    const body = (req.body && typeof req.body === "object" && !Array.isArray(req.body)
      ? req.body
      : {}) as Record<string, unknown>;
    const queryStr = (value: unknown): string => (typeof value === "string" ? value.trim() : "");
    const rawParam = (paramIdentifier ?? "").trim();
    const isParamNpsn = /^(?:\d{8}|[PK]\d{7})$/i.test(rawParam);
    const isParamUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawParam);
    const isParamEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawParam);

    const rawNpsnCandidate =
      (isParamNpsn ? rawParam : "") ||
      (typeof body.npsn === "string" ? body.npsn.trim() : "") ||
      queryStr(req.query.npsn);
    const npsn = rawNpsnCandidate && /^(?:\d{8}|[PK]\d{7})$/i.test(rawNpsnCandidate)
      ? rawNpsnCandidate.toUpperCase()
      : null;

    const sekolahId =
      (isParamUuid ? rawParam : null) ??
      (typeof body.sekolahId === "string" && body.sekolahId.trim()
        ? body.sekolahId.trim()
        : typeof body.tenantId === "string" && body.tenantId.trim()
          ? body.tenantId.trim()
          : typeof body.id === "string" && body.id.trim()
            ? body.id.trim()
            : queryStr(req.query.sekolahId) || queryStr(req.query.tenantId) || null);

    const slug =
      (!isParamNpsn && !isParamUuid && !isParamEmail && rawParam ? extractSubdomainSlug(rawParam) : null) ??
      (typeof body.slug === "string" ? extractSubdomainSlug(body.slug) : null) ??
      (typeof body.subdomain === "string" ? extractSubdomainSlug(body.subdomain) : null) ??
      (queryStr(req.query.slug) ? extractSubdomainSlug(queryStr(req.query.slug)) : null) ??
      (queryStr(req.query.subdomain) ? extractSubdomainSlug(queryStr(req.query.subdomain)) : null);

    const rawEmailCandidate =
      (isParamEmail ? rawParam : "") ||
      (typeof body.email === "string" ? body.email.trim() : "") ||
      (typeof body.adminEmail === "string" ? body.adminEmail.trim() : "") ||
      (typeof body.emailKontak === "string" ? body.emailKontak.trim() : "") ||
      queryStr(req.query.email) ||
      queryStr(req.query.adminEmail);
    const email = rawEmailCandidate && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmailCandidate)
      ? rawEmailCandidate.toLowerCase()
      : null;

    if (!npsn && !sekolahId && !slug && !email) {
      return res.status(400).json({ error: "NPSN, subdomain/slug, email, atau ID tenant wajib disertakan untuk penghapusan." });
    }

    try {
      const result = await store.deleteTenant({ sekolahId, npsn, slug, email });
      return res.status(200).json({
        success: true,
        ...result,
        message: result.deleted
          ? `Tenant ${result.nama || result.slug || npsn || email} beserta seluruh akun dan datanya berhasil dihapus bersih.`
          : "Tenant sudah tidak ada di LMS (idempotent).",
      });
    } catch (error) {
      console.error("Gagal menghapus tenant internal:", error);
      return res.status(503).json({ error: "Tenant belum dapat dihapus dari LMS." });
    }
  }

  router.patch("/tenants", (req, res) =>
    req.body?.status ? handleStatusUpdate(req, res) : handlePlanUpdate(req, res),
  );
  router.put("/tenants", (req, res) =>
    req.body?.status ? handleStatusUpdate(req, res) : handlePlanUpdate(req, res),
  );
  router.delete("/tenants", (req, res) => handleDeleteTenant(req, res));
  router.patch("/provision", (req, res) => handlePlanUpdate(req, res));
  router.put("/provision", (req, res) => handlePlanUpdate(req, res));
  router.delete("/provision", (req, res) => handleDeleteTenant(req, res));
  router.patch("/tenants/:npsn/plan", (req, res) => handlePlanUpdate(req, res, req.params.npsn));
  router.post("/tenants/:npsn/plan", (req, res) => handlePlanUpdate(req, res, req.params.npsn));
  router.put("/tenants/:npsn/plan", (req, res) => handlePlanUpdate(req, res, req.params.npsn));

  router.patch("/tenants/:npsn/status", (req, res) => handleStatusUpdate(req, res));
  router.put("/tenants/:npsn/status", (req, res) => handleStatusUpdate(req, res));
  router.post("/tenants/:npsn/status", (req, res) => handleStatusUpdate(req, res));
  router.patch("/tenants/:npsn", (req, res) =>
    req.body?.status ? handleStatusUpdate(req, res) : handlePlanUpdate(req, res, req.params.npsn),
  );
  router.put("/tenants/:npsn", (req, res) =>
    req.body?.status ? handleStatusUpdate(req, res) : handlePlanUpdate(req, res, req.params.npsn),
  );

  router.post("/tenants/:npsn/payment", (req, res) => handlePaymentSync(req, res, req.params.npsn));
  router.post("/payments", (req, res) => handlePaymentSync(req, res));

  router.delete("/tenants/:identifier", (req, res) => handleDeleteTenant(req, res, req.params.identifier));
  router.post("/tenants/:identifier/delete", (req, res) => handleDeleteTenant(req, res, req.params.identifier));

  router.post("/provision", async (req, res) => {
    const action = typeof req.body?.action === "string" ? req.body.action.trim().toLowerCase() : "";
    if (action === "delete" || action === "delete_tenant" || action === "delete-tenant") {
      return handleDeleteTenant(req, res);
    }
    if (
      ["update_status", "update-status", "update_tenant", "update-tenant", "bulk_update", "payment_verified"].includes(action) &&
      typeof req.body?.status === "string" &&
      req.body.status.trim().length > 0
    ) {
      return handleStatusUpdate(req, res);
    }
    if (isPlanUpdateRequest(req.body)) {
      return handlePlanUpdate(req, res);
    }
    const data = provisionInput(req.body);
    if (!data) {
      return res.status(400).json({
        error:
          "Data tenant tidak valid. Subdomain harus 1–63 huruf kecil atau angka tanpa spasi dan strip, serta bukan www; periksa juga NPSN, kontak, paket, dan expiresAt UTC di masa depan.",
      });
    }
    try {
      const temporaryPassword = generateTemporaryPassword();
      const rawResult = await store.provision(data, await hashPassword(temporaryPassword));
      const tenantId = typeof rawResult === "string" ? rawResult : rawResult.tenantId;
      const resolvedSubdomain = typeof rawResult === "string" ? data.subdomain : rawResult.subdomain;
      const idempotent = typeof rawResult !== "string" && rawResult.idempotent === true;

      const requestedSubStatus = normalizeIncomingSubStatus(req.body?.status);
      if (requestedSubStatus === "TRIAL") {
        await store.updateStatus(data.npsn, "ACTIVE", data.expiresAt, "TRIAL", {
          sekolahId: tenantId,
          npsn: data.npsn,
          slug: resolvedSubdomain,
        });
      }

      let seedSummary = null;
      if (!idempotent && data.isiKontenSiapPakai && store.seedMasterContent) {
        try {
          seedSummary = await store.seedMasterContent(tenantId);
        } catch (seedError) {
          console.warn("Gagal menyalin Pustaka Konten Pusat saat provisioning:", seedError);
        }
      }
      const appDomain = resolveAppDomain();
      if (idempotent) {
        return res.status(200).json({
          success: true,
          idempotent: true,
          tenantId,
          subdomain: resolvedSubdomain,
          loginUrl: `https://${resolvedSubdomain}.${appDomain}/login`,
          initialUsername: data.adminEmail,
        });
      }
      return res.status(201).json({
        success: true,
        tenantId,
        loginUrl: `https://${resolvedSubdomain}.${appDomain}/login`,
        initialUsername: data.adminEmail,
        temporaryPassword,
        ...(resolvedSubdomain !== data.subdomain ? { subdomain: resolvedSubdomain } : {}),
        ...(seedSummary ? { seedSummary } : {}),
      });
    } catch (error) {
      if (error instanceof ProvisionConflict) return res.status(409).json({ error: error.message });
      console.error("Gagal memproses provisioning internal:", error);
      return res.status(503).json({ error: "Provisioning belum dapat diproses." });
    }
  });

  return router;
}

export function internalProvisionRoutes(prisma: PrismaClient) {
  return internalProvisionRouter(prismaInternalStore(prisma), {
    secret: () => process.env.MASTER_PROVISION_SECRET,
  });
}
