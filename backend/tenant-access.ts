import { evaluateTenantTrialAccess } from "./trial-utils.js";

export type TenantAccessStatus = {
  status: "ACTIVE" | "SUSPENDED";
  plan?: string | null;
  expiresAt?: Date | string | null;
};

export type TenantBlockReason = "NOT_FOUND" | "SUSPENDED" | "EXPIRED" | null;

export function tenantAccessible(tenant: TenantAccessStatus | null, now = new Date()): boolean {
  return evaluateTenantTrialAccess(tenant, now).accessible;
}

export function tenantBlockReason(tenant: TenantAccessStatus | null, now = new Date()): TenantBlockReason {
  return evaluateTenantTrialAccess(tenant, now).reason;
}
