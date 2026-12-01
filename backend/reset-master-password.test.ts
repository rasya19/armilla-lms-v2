import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { PrismaClient } from "@prisma/client";
import {
  issueMasterResetCode,
  resetMasterAdminPassword,
  verifyAndConsumeMasterResetCode,
  verifyMasterRecoveryKey,
} from "./reset-master-password.js";

function createFakePlatformSettingStore() {
  const store = new Map<string, string>();
  return {
    store,
    platformSetting: {
      upsert: async (args: { where: { key: string }; create: { key: string; value: string }; update: { value: string } }) => {
        store.set(args.where.key, args.create.value);
        return { key: args.where.key, value: args.create.value };
      },
      findUnique: async (args: { where: { key: string } }) => {
        const value = store.get(args.where.key);
        return value !== undefined ? { key: args.where.key, value } : null;
      },
      update: async (args: { where: { key: string }; data: { value: string } }) => {
        store.set(args.where.key, args.data.value);
        return { key: args.where.key, value: args.data.value };
      },
      deleteMany: async (args: { where: { key: string } }) => {
        const deleted = store.delete(args.where.key) ? 1 : 0;
        return { count: deleted };
      },
    },
  };
}

test("resetMasterAdminPassword updates only active MASTER_ADMIN and revokes all sessions transactionally", async () => {
  let account: { id: string; peran: string; aktif: boolean; passwordHash: string } | null = {
    id: "master-1",
    peran: "MASTER_ADMIN",
    aktif: true,
    passwordHash: "old-hash",
  };
  let updated = 0;
  let revoked = 0;
  const settings = createFakePlatformSettingStore();

  const tx = {
    akun: {
      findUnique: async (args: { where: { email: string } }) => {
        assert.equal(args.where.email, "master@example.invalid");
        return account;
      },
      updateMany: async (args: { where: { peran: string; passwordHash: string }; data: { passwordHash: string; wajibGantiPassword: boolean } }) => {
        assert.equal(args.where.peran, "MASTER_ADMIN");
        assert.equal(args.where.passwordHash, "old-hash");
        assert.deepEqual(args.data, { passwordHash: "new-hash", wajibGantiPassword: false });
        updated += 1;
        return { count: 1 };
      },
    },
    sesiAkun: {
      updateMany: async (args: { where: { akunId: string; revokedAt: null }; data: { revokedAt: Date } }) => {
        assert.deepEqual(args.where, { akunId: "master-1", revokedAt: null });
        assert.ok(args.data.revokedAt instanceof Date);
        revoked += 1;
        return { count: 2 };
      },
    },
    platformSetting: settings.platformSetting,
  };

  const fakePrisma = {
    $transaction: async <T>(cb: (client: typeof tx) => Promise<T>) => cb(tx),
  } as unknown as PrismaClient;

  assert.equal(await resetMasterAdminPassword(fakePrisma, "  MASTER@Example.Invalid ", "new-hash"), true);
  assert.equal(updated, 1);
  assert.equal(revoked, 1);

  for (const invalid of [null, { ...account, peran: "ADMIN" }, { ...account, peran: "SISWA" }, { ...account, aktif: false }]) {
    account = invalid;
    assert.equal(await resetMasterAdminPassword(fakePrisma, "master@example.invalid", "new-hash"), false);
  }
  assert.equal(updated, 1);
  assert.equal(revoked, 1);
});

test("issueMasterResetCode and verifyAndConsumeMasterResetCode enforce expiry, single-use, and attempt limits", async () => {
  const settings = createFakePlatformSettingStore();
  const fakePrisma = { platformSetting: settings.platformSetting } as unknown as PrismaClient;

  const baseNow = new Date("2026-11-30T10:00:00.000Z");
  const { code } = await issueMasterResetCode(fakePrisma, "master@example.invalid", "master-1", baseNow);
  assert.equal(code.length, 8);

  // Wrong code increments attempts
  const bad1 = await verifyAndConsumeMasterResetCode(fakePrisma, "master@example.invalid", "WRONG123", baseNow);
  assert.deepEqual(bad1, { ok: false, reason: "INVALID" });

  // Formatted code with hyphen/lowercase succeeds and consumes the record
  const formatted = `${code.slice(0, 4).toLowerCase()}-${code.slice(4).toLowerCase()}`;
  const good = await verifyAndConsumeMasterResetCode(fakePrisma, "master@example.invalid", formatted, new Date(baseNow.getTime() + 60_000));
  assert.deepEqual(good, { ok: true, akunId: "master-1" });

  // Replay is rejected because code was consumed
  const replay = await verifyAndConsumeMasterResetCode(fakePrisma, "master@example.invalid", code, new Date(baseNow.getTime() + 61_000));
  assert.deepEqual(replay, { ok: false, reason: "NOT_FOUND" });

  // Expired code is rejected
  const issued2 = await issueMasterResetCode(fakePrisma, "master@example.invalid", "master-1", baseNow);
  const expired = await verifyAndConsumeMasterResetCode(
    fakePrisma,
    "master@example.invalid",
    issued2.code,
    new Date(baseNow.getTime() + 16 * 60 * 1000),
  );
  assert.deepEqual(expired, { ok: false, reason: "EXPIRED" });

  // Exceeding 5 attempts locks and deletes the code
  await issueMasterResetCode(fakePrisma, "master@example.invalid", "master-1", baseNow);
  for (let i = 0; i < 4; i++) {
    assert.deepEqual(await verifyAndConsumeMasterResetCode(fakePrisma, "master@example.invalid", "BADCODE0", baseNow), {
      ok: false,
      reason: "INVALID",
    });
  }
  assert.deepEqual(await verifyAndConsumeMasterResetCode(fakePrisma, "master@example.invalid", "BADCODE0", baseNow), {
    ok: false,
    reason: "LOCKED",
  });
});

test("verifyMasterRecoveryKey enforces minimum length and timing-safe matching", () => {
  const prevRecovery = process.env.MASTER_RECOVERY_KEY;
  const prevProvision = process.env.MASTER_PROVISION_SECRET;
  try {
    delete process.env.MASTER_RECOVERY_KEY;
    delete process.env.MASTER_PROVISION_SECRET;
    assert.equal(verifyMasterRecoveryKey("1234567890123456"), false);

    process.env.MASTER_RECOVERY_KEY = "short";
    assert.equal(verifyMasterRecoveryKey("short"), false);

    process.env.MASTER_RECOVERY_KEY = "super-secret-recovery-key-2026";
    assert.equal(verifyMasterRecoveryKey("wrong-secret-recovery-key-2026"), false);
    assert.equal(verifyMasterRecoveryKey("super-secret-recovery-key-2026"), true);

    delete process.env.MASTER_RECOVERY_KEY;
    process.env.MASTER_PROVISION_SECRET = "provision-fallback-secret-2026";
    assert.equal(verifyMasterRecoveryKey("provision-fallback-secret-2026"), true);
  } finally {
    if (prevRecovery === undefined) delete process.env.MASTER_RECOVERY_KEY;
    else process.env.MASTER_RECOVERY_KEY = prevRecovery;
    if (prevProvision === undefined) delete process.env.MASTER_PROVISION_SECRET;
    else process.env.MASTER_PROVISION_SECRET = prevProvision;
  }
});
