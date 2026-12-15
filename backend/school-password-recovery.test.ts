import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { PrismaClient } from "@prisma/client";
import {
  clearSchoolAdminResetCode,
  doesSchoolAdminPhoneMatch,
  generateTemporarySchoolPassword,
  getSchoolRecoveryCapabilities,
  getWhatsAppGatewayConfig,
  issueSchoolAdminResetCode,
  parseSchoolRecoveryIdentifier,
  resetSchoolAdminPasswordScoped,
  verifyAndConsumeSchoolAdminResetCode,
} from "./school-password-recovery.js";
import { resolveWhatsAppGatewayConfig, sendWhatsAppNotification } from "./notification-payment.js";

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

test("issueSchoolAdminResetCode and verifyAndConsumeSchoolAdminResetCode enforce tenant isolation, expiry, single-use, and attempt limits", async () => {
  const settings = createFakePlatformSettingStore();
  const fakePrisma = { platformSetting: settings.platformSetting } as unknown as PrismaClient;

  const baseNow = new Date("2026-12-11T10:00:00.000Z");
  const { code } = await issueSchoolAdminResetCode(fakePrisma, {
    email: "  PKBM@Example.Invalid ",
    akunId: "admin-1",
    sekolahId: "school-a",
    tenantScopeId: "school-a",
    now: baseNow,
  });
  assert.equal(code.length, 8);

  // Stored value must not contain plaintext code
  const storedValues = Array.from(settings.store.values());
  assert.equal(storedValues.length, 1);
  assert.equal(storedValues[0].includes(code), false);

  // Cross-tenant attempt must fail cleanly
  const crossTenant = await verifyAndConsumeSchoolAdminResetCode(fakePrisma, {
    email: "pkbm@example.invalid",
    submittedCode: code,
    tenantScopeId: "school-b",
    now: baseNow,
  });
  assert.deepEqual(crossTenant, { ok: false, reason: "NOT_FOUND" });

  // Wrong code increments attempts
  const bad1 = await verifyAndConsumeSchoolAdminResetCode(fakePrisma, {
    email: "pkbm@example.invalid",
    submittedCode: "WRONG123",
    tenantScopeId: "school-a",
    now: baseNow,
  });
  assert.deepEqual(bad1, { ok: false, reason: "INVALID" });

  // Formatted code with hyphen/lowercase succeeds and consumes the record
  const formatted = `${code.slice(0, 4).toLowerCase()}-${code.slice(4).toLowerCase()}`;
  const good = await verifyAndConsumeSchoolAdminResetCode(fakePrisma, {
    email: "pkbm@example.invalid",
    submittedCode: formatted,
    tenantScopeId: "school-a",
    now: new Date(baseNow.getTime() + 60_000),
  });
  assert.deepEqual(good, { ok: true, akunId: "admin-1", sekolahId: "school-a" });

  // Replay is rejected because code was consumed
  const replay = await verifyAndConsumeSchoolAdminResetCode(fakePrisma, {
    email: "pkbm@example.invalid",
    submittedCode: code,
    tenantScopeId: "school-a",
    now: new Date(baseNow.getTime() + 61_000),
  });
  assert.deepEqual(replay, { ok: false, reason: "NOT_FOUND" });

  // Expired code is rejected
  const issued2 = await issueSchoolAdminResetCode(fakePrisma, {
    email: "pkbm@example.invalid",
    akunId: "admin-1",
    sekolahId: "school-a",
    tenantScopeId: "school-a",
    now: baseNow,
  });
  const expired = await verifyAndConsumeSchoolAdminResetCode(fakePrisma, {
    email: "pkbm@example.invalid",
    submittedCode: issued2.code,
    tenantScopeId: "school-a",
    now: new Date(baseNow.getTime() + 16 * 60 * 1000),
  });
  assert.deepEqual(expired, { ok: false, reason: "EXPIRED" });

  // Exceeding 5 attempts locks and deletes the code
  await issueSchoolAdminResetCode(fakePrisma, {
    email: "pkbm@example.invalid",
    akunId: "admin-1",
    sekolahId: "school-a",
    tenantScopeId: "school-a",
    now: baseNow,
  });
  for (let i = 0; i < 4; i++) {
    assert.deepEqual(
      await verifyAndConsumeSchoolAdminResetCode(fakePrisma, {
        email: "pkbm@example.invalid",
        submittedCode: "BADCODE0",
        tenantScopeId: "school-a",
        now: baseNow,
      }),
      { ok: false, reason: "INVALID" },
    );
  }
  assert.deepEqual(
    await verifyAndConsumeSchoolAdminResetCode(fakePrisma, {
      email: "pkbm@example.invalid",
      submittedCode: "BADCODE0",
      tenantScopeId: "school-a",
      now: baseNow,
    }),
    { ok: false, reason: "LOCKED" },
  );

  // clearSchoolAdminResetCode cleans up issued record
  await issueSchoolAdminResetCode(fakePrisma, {
    email: "pkbm@example.invalid",
    akunId: "admin-1",
    sekolahId: "school-a",
    tenantScopeId: "school-a",
    now: baseNow,
  });
  await clearSchoolAdminResetCode(fakePrisma, "pkbm@example.invalid", "school-a");
  assert.equal(settings.store.size, 0);
});

test("resetSchoolAdminPasswordScoped updates only matching active school ADMIN and revokes sessions", async () => {
  let account: { id: string; peran: string; aktif: boolean; sekolahId: string | null; passwordHash: string } | null = {
    id: "admin-1",
    peran: "ADMIN",
    aktif: true,
    sekolahId: "school-a",
    passwordHash: "old-hash",
  };
  let updated = 0;
  let revoked = 0;
  const settings = createFakePlatformSettingStore();

  const tx = {
    akun: {
      findUnique: async (args: { where: { email: string } }) => {
        assert.equal(args.where.email, "admin@school-a.invalid");
        return account;
      },
      updateMany: async (args: {
        where: { id: string; peran: string; sekolahId: string; passwordHash: string };
        data: { passwordHash: string; wajibGantiPassword: boolean };
      }) => {
        assert.equal(args.where.id, "admin-1");
        assert.equal(args.where.peran, "ADMIN");
        assert.equal(args.where.sekolahId, "school-a");
        assert.equal(args.where.passwordHash, "old-hash");
        assert.deepEqual(args.data, { passwordHash: "new-hash", wajibGantiPassword: false });
        updated += 1;
        return { count: 1 };
      },
    },
    sesiAkun: {
      updateMany: async (args: { where: { akunId: string; revokedAt: null }; data: { revokedAt: Date } }) => {
        assert.deepEqual(args.where, { akunId: "admin-1", revokedAt: null });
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

  // Reject mismatched tenantScopeId
  assert.equal(
    await resetSchoolAdminPasswordScoped(fakePrisma, {
      email: "admin@school-a.invalid",
      akunId: "admin-1",
      sekolahId: "school-a",
      passwordHash: "new-hash",
      tenantScopeId: "school-b",
    }),
    false,
  );
  assert.equal(updated, 0);

  // Succeed for matching active school ADMIN
  assert.equal(
    await resetSchoolAdminPasswordScoped(fakePrisma, {
      email: "  ADMIN@School-A.Invalid ",
      akunId: "admin-1",
      sekolahId: "school-a",
      passwordHash: "new-hash",
      tenantScopeId: "school-a",
    }),
    true,
  );
  assert.equal(updated, 1);
  assert.equal(revoked, 1);

  // Reject non-admin, inactive, wrong school, or missing account
  for (const invalid of [
    null,
    { ...account, peran: "MASTER_ADMIN" },
    { ...account, peran: "GURU" },
    { ...account, aktif: false },
    { ...account, sekolahId: "school-b" },
    { ...account, sekolahId: null },
  ]) {
    account = invalid;
    assert.equal(
      await resetSchoolAdminPasswordScoped(fakePrisma, {
        email: "admin@school-a.invalid",
        akunId: "admin-1",
        sekolahId: "school-a",
        passwordHash: "new-hash",
        tenantScopeId: "school-a",
      }),
      false,
    );
  }
  assert.equal(updated, 1);
  assert.equal(revoked, 1);
});

test("getSchoolRecoveryCapabilities reflects SMTP and WhatsApp gateway env vars", () => {
  const prev = {
    SMTP_HOST: process.env.SMTP_HOST,
    SMTP_USER: process.env.SMTP_USER,
    SMTP_PASSWORD: process.env.SMTP_PASSWORD,
    WA_GATEWAY_URL: process.env.WA_GATEWAY_URL,
    WA_GATEWAY_TOKEN: process.env.WA_GATEWAY_TOKEN,
  };
  try {
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASSWORD;
    delete process.env.WA_GATEWAY_URL;
    delete process.env.WA_GATEWAY_TOKEN;
    assert.deepEqual(getSchoolRecoveryCapabilities(), { emailEnabled: false, whatsappEnabled: false });

    process.env.SMTP_HOST = "smtp.example.invalid";
    process.env.SMTP_USER = "noreply@example.invalid";
    process.env.SMTP_PASSWORD = "secret";
    assert.deepEqual(getSchoolRecoveryCapabilities(), { emailEnabled: true, whatsappEnabled: false });

    process.env.WA_GATEWAY_URL = "https://wa.example.invalid/send";
    process.env.WA_GATEWAY_TOKEN = "token-123";
    assert.deepEqual(getSchoolRecoveryCapabilities(), { emailEnabled: true, whatsappEnabled: true });
  } finally {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});

test("doesSchoolAdminPhoneMatch normalizes Indonesian WhatsApp formats and rejects mismatches", () => {
  assert.equal(doesSchoolAdminPhoneMatch("0812-3456-7890", "+62 812 3456 7890"), true);
  assert.equal(doesSchoolAdminPhoneMatch("6281234567890", "081234567890"), true);
  assert.equal(doesSchoolAdminPhoneMatch("081234567890", ""), true);
  assert.equal(doesSchoolAdminPhoneMatch("081234567890", "081299998888"), false);
  assert.equal(doesSchoolAdminPhoneMatch(null, "081234567890"), false);
  assert.equal(doesSchoolAdminPhoneMatch("081234567890", "123"), false);
});

test("parseSchoolRecoveryIdentifier detects email, Indonesian WhatsApp number, and invalid inputs", () => {
  assert.deepEqual(parseSchoolRecoveryIdentifier("  PKBM@Example.ID "), {
    kind: "email",
    value: "pkbm@example.id",
  });
  assert.deepEqual(parseSchoolRecoveryIdentifier("0812-3456-7890"), {
    kind: "phone",
    value: "6281234567890",
  });
  assert.deepEqual(parseSchoolRecoveryIdentifier("+62 812 3456 7890"), {
    kind: "phone",
    value: "6281234567890",
  });
  assert.deepEqual(parseSchoolRecoveryIdentifier("not-an-email"), { kind: "invalid" });
  assert.deepEqual(parseSchoolRecoveryIdentifier("12345"), { kind: "invalid" });
});

test("generateTemporarySchoolPassword produces strong 10-char mixed password and FONNTE_TOKEN defaults to Fonnte endpoint", () => {
  const pw = generateTemporarySchoolPassword();
  assert.equal(pw.length, 10);
  assert.match(pw, /[A-Z]/);
  assert.match(pw, /[a-z]/);
  assert.match(pw, /[0-9]/);

  const prev = {
    WA_GATEWAY_URL: process.env.WA_GATEWAY_URL,
    WA_GATEWAY_TOKEN: process.env.WA_GATEWAY_TOKEN,
    FONNTE_TOKEN: process.env.FONNTE_TOKEN,
  };
  try {
    delete process.env.WA_GATEWAY_URL;
    delete process.env.WA_GATEWAY_TOKEN;
    process.env.FONNTE_TOKEN = "fonnte-test-token";
    assert.deepEqual(getWhatsAppGatewayConfig(), {
      url: "https://api.fonnte.com/send",
      token: "fonnte-test-token",
    });
  } finally {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});

test("sendWhatsAppNotification uses FONNTE_TOKEN with Fonnte default endpoint and checks Fonnte status field", async () => {
  const prev = {
    WA_GATEWAY_URL: process.env.WA_GATEWAY_URL,
    WA_GATEWAY_TOKEN: process.env.WA_GATEWAY_TOKEN,
    FONNTE_TOKEN: process.env.FONNTE_TOKEN,
  };
  const originalFetch = globalThis.fetch;
  let lastUrl = "";
  let lastAuth = "";
  let lastBody: Record<string, unknown> | null = null;
  let mockPayload: Record<string, unknown> = { status: true };

  try {
    delete process.env.WA_GATEWAY_URL;
    delete process.env.WA_GATEWAY_TOKEN;
    process.env.FONNTE_TOKEN = "fonnte-live-token";

    assert.deepEqual(resolveWhatsAppGatewayConfig(), {
      url: "https://api.fonnte.com/send",
      token: "fonnte-live-token",
    });

    globalThis.fetch = async (input, init) => {
      lastUrl = String(input);
      lastAuth = String((init?.headers as Record<string, string>)?.Authorization ?? "");
      lastBody = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      return new Response(JSON.stringify(mockPayload), { status: 200 });
    };

    const ok = await sendWhatsAppNotification("0812-3456-7890", "Selamat datang di SIPUT PKBM!");
    assert.equal(ok, true);
    assert.equal(lastUrl, "https://api.fonnte.com/send");
    assert.equal(lastAuth, "fonnte-live-token");
    assert.equal(lastBody?.target, "6281234567890");

    mockPayload = { status: false, reason: "device disconnected" };
    const rejected = await sendWhatsAppNotification("0812-3456-7890", "Selamat datang!");
    assert.equal(rejected, false);
  } finally {
    globalThis.fetch = originalFetch;
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});
