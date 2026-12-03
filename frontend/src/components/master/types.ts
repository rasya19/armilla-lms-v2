import type { PlanSlug } from "../subscriptionPlans";
import { isTenantTrialStatus } from "../trialDates";

export type MasterTenantItem = {
  id: string;
  nama: string;
  slug: string;
  npsn: string | null;
  plan?: PlanSlug;
  status?: string;
  expiresAt?: string | null;
  kabupatenKota?: string | null;
  izinVervalDinas?: boolean;
};

export type TenantStatusFilter = "ALL" | "ACTIVE" | "TRIAL" | "SUSPENDED" | "EXPIRED";

export type TenantStatusCounts = {
  ALL: number;
  ACTIVE: number;
  TRIAL: number;
  SUSPENDED: number;
  EXPIRED: number;
};

export type DestructiveActionSpec = {
  kind: "suspend" | "delete";
  title: string;
  description: string;
  confirmLabel: string;
  requireConfirmWord?: string;
  targets: Array<{ id: string; nama: string; npsn: string | null; slug: string }>;
};

export function resolveTenantEffectiveStatus(school: MasterTenantItem): Exclude<TenantStatusFilter, "ALL"> {
  const upper = (school.status ?? "ACTIVE").toUpperCase();
  if (upper === "SUSPENDED") return "SUSPENDED";
  if (school.expiresAt) {
    const expMs = Date.parse(school.expiresAt);
    if (Number.isFinite(expMs) && expMs <= Date.now()) return "EXPIRED";
  }
  if (isTenantTrialStatus({ status: school.status, plan: school.plan, expiresAt: school.expiresAt })) {
    return "TRIAL";
  }
  return "ACTIVE";
}

export function computeTenantStatusCounts(schools: MasterTenantItem[]): TenantStatusCounts {
  const counts: TenantStatusCounts = {
    ALL: schools.length,
    ACTIVE: 0,
    TRIAL: 0,
    SUSPENDED: 0,
    EXPIRED: 0,
  };
  for (const s of schools) {
    counts[resolveTenantEffectiveStatus(s)] += 1;
  }
  return counts;
}
