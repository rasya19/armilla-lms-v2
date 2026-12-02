import { strict as assert } from "node:assert";
import { once } from "node:events";
import { test } from "node:test";
import express from "express";
import {
  buildTrialExpiredPayload,
  calculateTrialEndDate,
  DAY_MS,
  evaluateTenantTrialAccess,
  generateSchoolBaseSlug,
  isTrialExpired,
  isTrialPlan,
  parseTrialSignup,
  pickNextAvailableSlug,
  resolveUniqueSchoolSlug,
  TRIAL_DURATION_DAYS,
  TRIAL_EXPIRED_CODE,
} from "./trial-utils.js";
import { tenantAccessible, tenantBlockReason } from "./tenant-access.js";

test("trial utilities compute exact 14-day end date, strict server-time expiry status, and fail closed on missing trial expiry", () => {
  const start = new Date("2026-01-01T00:00:00.000Z");
  const end = calculateTrialEndDate(start);
  assert.equal(end.getTime() - start.getTime(), TRIAL_DURATION_DAYS * DAY_MS);
  assert.equal(end.toISOString(), "2026-01-15T00:00:00.000Z");

  assert.equal(tenantAccessible({ status: "ACTIVE", expiresAt: end }, new Date("2026-01-14T23:59:59.000Z")), true);
  assert.equal(tenantBlockReason({ status: "ACTIVE", expiresAt: end }, new Date("2026-01-14T23:59:59.000Z")), null);

  assert.equal(tenantAccessible({ status: "ACTIVE", expiresAt: end }, end), false);
  assert.equal(tenantBlockReason({ status: "ACTIVE", expiresAt: end }, end), "EXPIRED");
  assert.equal(tenantBlockReason({ status: "SUSPENDED", expiresAt: end }, start), "SUSPENDED");
  assert.equal(tenantBlockReason(null, start), "NOT_FOUND");

  // Strict TRIAL rules: trial plan with null or invalid expiresAt MUST fail closed as EXPIRED
  assert.equal(isTrialPlan("TRIAL"), true);
  assert.equal(isTrialPlan("uji_coba"), true);
  assert.equal(isTrialPlan("pro"), false);
  assert.equal(evaluateTenantTrialAccess({ status: "ACTIVE", plan: "TRIAL", expiresAt: null }, start).reason, "EXPIRED");
  assert.equal(evaluateTenantTrialAccess({ status: "ACTIVE", plan: "TRIAL", expiresAt: "invalid-date" }, start).reason, "EXPIRED");
  assert.equal(isTrialExpired(null, start, "TRIAL"), true);
  assert.equal(isTrialExpired(null, start, "pro"), false);

  // Active paid plans with null or future expiresAt must remain accessible
  assert.equal(evaluateTenantTrialAccess({ status: "ACTIVE", plan: "pro", expiresAt: null }, start).accessible, true);
  assert.equal(evaluateTenantTrialAccess({ status: "ACTIVE", plan: "reguler", expiresAt: end }, start).accessible, true);

  const payload = buildTrialExpiredPayload(end);
  assert.equal(payload.error, TRIAL_EXPIRED_CODE);
  assert.equal(payload.code, "TENANT_EXPIRED");
  assert.ok(payload.message.includes("Masa uji coba"));
  assert.equal(payload.expiresAt, end.toISOString());

  const valid = parseTrialSignup({
    namaSekolah: "PKBM Harapan Baru",
    slug: "harapan-baru",
    npsn: "P9912345",
    wilayah: "Kota Bandung",
    namaKontak: "Budi Santoso",
    emailKontak: "admin@harapan.sch.id",
    teleponKontak: "081234567890",
    password: "password-aman",
    paket: "Pro",
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.data.slug, "harapan-baru");
    assert.equal(valid.data.planSlug, "pro");
  }

  const reserved = parseTrialSignup({
    namaSekolah: "PKBM Sandbox",
    slug: "sandbox",
    namaKontak: "Budi",
    emailKontak: "admin@harapan.sch.id",
    teleponKontak: "081234567890",
    password: "password-aman",
  });
  assert.equal(reserved.ok, false);

  const shortPassword = parseTrialSignup({
    namaSekolah: "PKBM Harapan",
    slug: "pkbm-harapan-ok",
    namaKontak: "Budi",
    emailKontak: "admin@harapan.sch.id",
    teleponKontak: "081234567890",
    password: "123",
  });
  assert.equal(shortPassword.ok, false);
});

test("14-day free trial signup provisions school and automatically blocks after end date expires", async () => {
  process.env.DATABASE_URL = "postgresql://test:test@127.0.0.1:5432/test";
  process.env.NODE_ENV = "test";
  delete process.env.VERCEL;
  process.env.APP_ORIGIN = "https://pkbm.siput.id";
  process.env.LOGIN_RATE_LIMIT_SECRET = "cd".repeat(32);

  const { prisma, loginPool } = await import("./db.js");
  const { hashPassword } = await import("./password.js");
  const { default: app } = await import("./server.js");

  type SchoolRec = {
    id: string;
    nama: string;
    slug: string;
    npsn: string | null;
    kabupatenKota: string | null;
    plan: string;
    status: "ACTIVE" | "SUSPENDED";
    themeKey: string;
    expiresAt: Date | null;
  };
  type AccountRec = {
    id: string;
    sekolahId: string | null;
    nama: string;
    email: string;
    passwordHash: string;
    peran: "MASTER_ADMIN" | "DINAS" | "ADMIN" | "GURU" | "SISWA";
    aktif: boolean;
    wajibGantiPassword: boolean;
    guruId: string | null;
    siswaId: string | null;
    wilayahKabupaten?: string | null;
  };
  type SessionRec = {
    tokenHash: string;
    akunId: string;
    expiresAt: Date;
    revokedAt: Date | null;
  };

  const schools = new Map<string, SchoolRec>();
  const accountsByEmail = new Map<string, AccountRec>();
  const accountsById = new Map<string, AccountRec>();
  const sessionsByHash = new Map<string, SessionRec>();

  let registrationCounter = 0;

  Object.defineProperty(loginPool, "connect", {
    configurable: true,
    value: async () => ({
      query: async () => ({ rows: [] }),
      release: () => undefined,
    }),
  });
  Object.defineProperty(loginPool, "query", {
    configurable: true,
    value: async (_sql: string, values?: [string, number]) => {
      if (!values) return { rows: [] };
      return { rows: [{ count: ++registrationCounter, remaining: values[1] }] };
    },
  });

  Object.defineProperty(prisma.platformSetting, "findUnique", {
    configurable: true,
    value: async () => ({ value: "ocean" }),
  });

  Object.defineProperty(prisma.websiteSettings, "findUnique", {
    configurable: true,
    value: async () => null,
  });
  Object.defineProperty(prisma.websiteSettings, "create", {
    configurable: true,
    value: async () => ({}),
  });
  Object.defineProperty(prisma.pendaftaranSekolah, "create", {
    configurable: true,
    value: async () => ({ id: "pendaftaran-1" }),
  });

  const findSchool = (where: { id?: string; slug?: string; npsn?: string } | undefined): SchoolRec | null => {
    if (!where) return null;
    if (where.id) return schools.get(where.id) ?? null;
    for (const s of schools.values()) {
      if (where.slug && s.slug === where.slug) return s;
      if (where.npsn && s.npsn === where.npsn) return s;
    }
    return null;
  };

  Object.defineProperty(prisma.sekolah, "findUnique", {
    configurable: true,
    value: async ({ where }: { where: { id?: string; slug?: string; npsn?: string } }) => findSchool(where),
  });
  Object.defineProperty(prisma.sekolah, "findFirst", {
    configurable: true,
    value: async ({ where }: { where?: { nama?: { equals?: string } } }) => {
      const target = where?.nama?.equals?.toLowerCase();
      if (!target) return null;
      for (const s of schools.values()) {
        if (s.nama.toLowerCase() === target) return s;
      }
      return null;
    },
  });

  Object.defineProperty(prisma.akun, "findUnique", {
    configurable: true,
    value: async ({ where }: { where: { email?: string; id?: string } }) => {
      if (where.email) {
        const a = accountsByEmail.get(where.email) ?? null;
        if (!a) return null;
        return {
          ...a,
          siswa: null,
          guru: a.peran === "GURU" ? { sekolahId: a.sekolahId, status: "Aktif" } : null,
        };
      }
      if (where.id) return accountsById.get(where.id) ?? null;
      return null;
    },
  });

  Object.defineProperty(prisma.sesiAkun, "findUnique", {
    configurable: true,
    value: async ({ where }: { where: { tokenHash: string } }) => {
      const sess = sessionsByHash.get(where.tokenHash);
      if (!sess) return null;
      const acct = accountsById.get(sess.akunId);
      if (!acct) return null;
      const school = acct.sekolahId ? (schools.get(acct.sekolahId) ?? null) : null;
      return {
        ...sess,
        akun: {
          ...acct,
          guru: acct.peran === "GURU" ? { sekolahId: acct.sekolahId, status: "Aktif" } : null,
          siswa: null,
          sekolah: school ? { id: school.id, status: school.status, plan: school.plan, expiresAt: school.expiresAt } : null,
        },
      };
    },
  });

  Object.defineProperty(prisma.sesiAkun, "updateMany", {
    configurable: true,
    value: async ({ where, data }: { where: { tokenHash?: string }; data: { revokedAt?: Date } }) => {
      let count = 0;
      if (where.tokenHash) {
        const sess = sessionsByHash.get(where.tokenHash);
        if (sess && !sess.revokedAt) {
          sess.revokedAt = data.revokedAt ?? new Date();
          count = 1;
        }
      }
      return { count };
    },
  });

  Object.defineProperty(prisma.guru, "findFirst", {
    configurable: true,
    value: async () => ({
      id: "guru-trial-1",
      nama: "Tutor Uji Coba",
      email: "tutor@trial-pkbm.sch.id",
      nuptk: null,
      telepon: null,
      mapelUtama: "Matematika",
    }),
  });

  Object.defineProperty(prisma, "$transaction", {
    configurable: true,
    value: async (fn: (tx: object) => Promise<unknown>) => {
      let currentAccountId: string | null = null;
      return fn({
        sekolah: {
          create: async ({ data }: { data: Partial<SchoolRec> }) => {
            const rec: SchoolRec = {
              id: `school-${schools.size + 1}`,
              nama: String(data.nama),
              slug: String(data.slug),
              npsn: data.npsn ?? null,
              kabupatenKota: data.kabupatenKota ?? null,
              plan: String(data.plan ?? "pro"),
              status: data.status ?? "ACTIVE",
              themeKey: String(data.themeKey ?? "ocean"),
              expiresAt: data.expiresAt ?? null,
            };
            schools.set(rec.id, rec);
            return rec;
          },
        },
        akun: {
          create: async ({ data }: { data: Partial<AccountRec> }) => {
            const rec: AccountRec = {
              id: `akun-${accountsById.size + 1}`,
              sekolahId: String(data.sekolahId),
              nama: String(data.nama),
              email: String(data.email),
              passwordHash: String(data.passwordHash),
              peran: data.peran ?? "ADMIN",
              aktif: data.aktif ?? true,
              wajibGantiPassword: data.wajibGantiPassword ?? false,
              guruId: data.guruId ?? null,
              siswaId: data.siswaId ?? null,
            };
            accountsByEmail.set(rec.email, rec);
            accountsById.set(rec.id, rec);
            return rec;
          },
        },
        $queryRaw: async (_strings: TemplateStringsArray, idVal: string) => {
          if (!currentAccountId) {
            currentAccountId = idVal;
            const acct = accountsById.get(idVal);
            return acct ? [{ passwordHash: acct.passwordHash, aktif: acct.aktif, peran: acct.peran, sekolahId: acct.sekolahId }] : [];
          }
          const school = schools.get(idVal);
          return school ? [{ status: school.status, plan: school.plan, expiresAt: school.expiresAt }] : [];
        },
        sesiAkun: {
          create: async ({ data }: { data: { akunId: string; tokenHash: string; expiresAt: Date } }) => {
            const sess: SessionRec = { ...data, revokedAt: null };
            sessionsByHash.set(data.tokenHash, sess);
            return sess;
          },
        },
      });
    },
  });

  const server = express()
    .use((req, _res, next) => {
      if (req.get("x-test-host")) req.headers.host = req.get("x-test-host");
      next();
    })
    .use(app)
    .listen(0, "127.0.0.1");
  await once(server, "listening");

  try {
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const base = `http://127.0.0.1:${address.port}`;
    const mainHost = "pkbm.siput.id";
    const trialSlug = "pkbm-coba-gratis";
    const trialHost = `${trialSlug}.pkbm.siput.id`;

    // 1. Signup via Coba Gratis 14 Hari on main domain
    const signupRes = await fetch(`${base}/api/pendaftaran-sekolah/coba-gratis`, {
      method: "POST",
      headers: {
        "x-test-host": mainHost,
        origin: `https://${mainHost}`,
        "content-type": "application/json",
        "x-vercel-forwarded-for": "198.51.100.10",
      },
      body: JSON.stringify({
        namaSekolah: "PKBM Coba Gratis",
        slug: trialSlug,
        npsn: "P9988776",
        wilayah: "Kota Yogyakarta",
        namaKontak: "Admin Uji Coba",
        emailKontak: "admin@trial-pkbm.sch.id",
        teleponKontak: "081234567890",
        password: "trial-password-123",
        paket: "Pro",
      }),
    });
    assert.equal(signupRes.status, 201);
    const signupBody = await signupRes.json() as {
      trialDays: number;
      startDate: string;
      endDate: string;
      expiresAt: string;
      sekolah: { id: string; slug: string; npsn: string; expiresAt: string; status: string };
    };
    assert.equal(signupBody.trialDays, 14);
    assert.equal(signupBody.sekolah.slug, trialSlug);
    assert.equal(signupBody.sekolah.npsn, "P9988776");
    assert.equal(signupBody.sekolah.status, "ACTIVE");
    const deltaMs = new Date(signupBody.endDate).getTime() - new Date(signupBody.startDate).getTime();
    assert.equal(deltaMs, 14 * DAY_MS);

    // Duplicate subdomain must return 409
    const dupRes = await fetch(`${base}/api/pendaftaran-sekolah/coba-gratis`, {
      method: "POST",
      headers: {
        "x-test-host": mainHost,
        origin: `https://${mainHost}`,
        "content-type": "application/json",
        "x-vercel-forwarded-for": "198.51.100.10",
      },
      body: JSON.stringify({
        namaSekolah: "PKBM Lain",
        slug: trialSlug,
        npsn: "P9988777",
        namaKontak: "Admin Lain",
        emailKontak: "lain@trial-pkbm.sch.id",
        teleponKontak: "081299998888",
        password: "trial-password-123",
      }),
    });
    assert.equal(dupRes.status, 409);

    // Seed a teacher account for LMS expiry verification
    const school = schools.get(signupBody.sekolah.id);
    assert.ok(school);
    const guruHash = await hashPassword("guru-password-123");
    const guruAccount: AccountRec = {
      id: "akun-guru-trial",
      sekolahId: school.id,
      nama: "Tutor Uji Coba",
      email: "tutor@trial-pkbm.sch.id",
      passwordHash: guruHash,
      peran: "GURU",
      aktif: true,
      wajibGantiPassword: false,
      guruId: "guru-trial-1",
      siswaId: null,
    };
    accountsByEmail.set(guruAccount.email, guruAccount);
    accountsById.set(guruAccount.id, guruAccount);

    // 2. While active (before 14 days elapse): tenant context, public lookup, admin login, session, and LMS login work
    const ctxActive = await fetch(`${base}/api/tenant/context`, {
      headers: { "x-test-host": trialHost },
    });
    assert.equal(ctxActive.status, 200);

    const publicActive = await fetch(`${base}/api/public/sekolah/${trialSlug}`, {
      headers: { "x-test-host": trialHost },
    });
    assert.equal(publicActive.status, 200);
    const publicJson = await publicActive.json() as { expiresAt: string | null };
    assert.equal(publicJson.expiresAt, signupBody.expiresAt);

    const adminLoginRes = await fetch(`${base}/api/auth/sekolah/login`, {
      method: "POST",
      headers: {
        "x-test-host": trialHost,
        origin: `https://${trialHost}`,
        "content-type": "application/json",
        "x-vercel-forwarded-for": "198.51.100.11",
      },
      body: JSON.stringify({ email: "admin@trial-pkbm.sch.id", password: "trial-password-123" }),
    });
    assert.equal(adminLoginRes.status, 200);
    const adminCookie = adminLoginRes.headers.get("set-cookie")?.split(";")[0];
    assert.ok(adminCookie);

    const adminSessionActive = await fetch(`${base}/api/auth/sekolah/session`, {
      headers: { "x-test-host": trialHost, cookie: adminCookie },
    });
    assert.equal(adminSessionActive.status, 200);

    const lmsLoginRes = await fetch(`${base}/api/auth/lms/login`, {
      method: "POST",
      headers: {
        "x-test-host": trialHost,
        origin: `https://${trialHost}`,
        "content-type": "application/json",
        "x-vercel-forwarded-for": "198.51.100.12",
      },
      body: JSON.stringify({ identitas: "tutor@trial-pkbm.sch.id", password: "guru-password-123", peran: "GURU" }),
    });
    assert.equal(lmsLoginRes.status, 200);
    const lmsCookie = lmsLoginRes.headers.get("set-cookie")?.split(";")[0];
    assert.ok(lmsCookie);

    // 3. Fast-forward past 14 days (set expiresAt in the past): everything is automatically blocked!
    school.expiresAt = new Date(Date.now() - 60_000);

    const ctxExpired = await fetch(`${base}/api/tenant/context`, {
      headers: { "x-test-host": trialHost },
    });
    assert.equal(ctxExpired.status, 404);
    const ctxExpiredBody = await ctxExpired.json() as { code: string; expiresAt: string };
    assert.equal(ctxExpiredBody.code, "TENANT_EXPIRED");
    assert.ok(ctxExpiredBody.expiresAt);

    const publicExpired = await fetch(`${base}/api/public/sekolah/${trialSlug}`, {
      headers: { "x-test-host": mainHost },
    });
    assert.equal(publicExpired.status, 404);
    const publicExpiredBody = await publicExpired.json() as { code: string };
    assert.equal(publicExpiredBody.code, "TENANT_EXPIRED");

    // Existing admin & LMS cookies must be blocked immediately with 403 { error: "TRIAL_EXPIRED", code: "TENANT_EXPIRED", message }
    // across session checks AND operational endpoints on both localhost and school subdomain!
    const adminSessionExpired = await fetch(`${base}/api/auth/sekolah/session`, {
      headers: { "x-test-host": "localhost:3000", cookie: adminCookie },
    });
    assert.equal(adminSessionExpired.status, 403);
    const adminSessionExpiredBody = await adminSessionExpired.json() as { error: string; code: string; message: string };
    assert.equal(adminSessionExpiredBody.error, "TRIAL_EXPIRED");
    assert.equal(adminSessionExpiredBody.code, "TENANT_EXPIRED");
    assert.ok(adminSessionExpiredBody.message.includes("Masa uji coba"));

    const lmsSessionExpired = await fetch(`${base}/api/auth/lms/session`, {
      headers: { "x-test-host": "localhost:3000", cookie: lmsCookie },
    });
    assert.equal(lmsSessionExpired.status, 403);
    const lmsSessionExpiredBody = await lmsSessionExpired.json() as { error: string; code: string; message: string };
    assert.equal(lmsSessionExpiredBody.error, "TRIAL_EXPIRED");
    assert.equal(lmsSessionExpiredBody.code, "TENANT_EXPIRED");

    // Operational tenant endpoints with old valid cookies MUST return 403 TRIAL_EXPIRED on both localhost & subdomain
    const operationalTargets: Array<{ path: string; cookie: string; host: string }> = [
      { path: "/api/sekolah/ringkasan", cookie: adminCookie, host: "localhost:3000" },
      { path: "/api/sekolah/pengaturan", cookie: adminCookie, host: "localhost:3000" },
      { path: "/api/sekolah/identitas", cookie: adminCookie, host: "localhost:3000" },
      { path: "/api/sekolah/rekap-akademik", cookie: adminCookie, host: trialHost },
      { path: "/api/verval/siswa", cookie: adminCookie, host: "localhost:3000" },
      { path: "/api/lms/beranda", cookie: lmsCookie, host: "localhost:3000" },
      { path: "/api/lms/beranda", cookie: lmsCookie, host: trialHost },
      { path: "/api/auth/me", cookie: adminCookie, host: "localhost:3000" },
    ];
    for (const target of operationalTargets) {
      const resp = await fetch(`${base}${target.path}`, {
        headers: { "x-test-host": target.host, cookie: target.cookie },
      });
      assert.equal(resp.status, 403, `Expected 403 on ${target.host}${target.path}, got ${resp.status}`);
      const payload = await resp.json() as { error: string; code: string; message: string };
      assert.equal(payload.error, "TRIAL_EXPIRED", `Expected TRIAL_EXPIRED on ${target.host}${target.path}`);
      assert.equal(payload.code, "TENANT_EXPIRED");
      assert.ok(payload.message.length > 10);
    }

    // Fail-closed check: TRIAL plan with null expiresAt is ALSO blocked with 403 TRIAL_EXPIRED
    school.plan = "TRIAL";
    school.expiresAt = null;
    const trialNoExpiryRes = await fetch(`${base}/api/sekolah/pengaturan`, {
      headers: { "x-test-host": "localhost:3000", cookie: adminCookie },
    });
    assert.equal(trialNoExpiryRes.status, 403);
    assert.equal((await trialNoExpiryRes.json() as { error: string }).error, "TRIAL_EXPIRED");

    // Restore past expiry date for login checks
    school.plan = "pro";
    school.expiresAt = new Date(Date.now() - 60_000);

    // Master Admin & Dinas sessions must NEVER be blocked even if browser also sends an expired tenant cookie
    const { createHash } = await import("node:crypto");
    const masterToken = "a".repeat(64);
    const dinasToken = "b".repeat(64);
    const masterAccount: AccountRec = {
      id: "akun-master-1",
      sekolahId: null,
      nama: "Super Admin",
      email: "master@siput.id",
      passwordHash: guruHash,
      peran: "MASTER_ADMIN",
      aktif: true,
      wajibGantiPassword: false,
      guruId: null,
      siswaId: null,
    };
    const dinasAccount: AccountRec = {
      id: "akun-dinas-1",
      sekolahId: null,
      nama: "Admin Dinas",
      email: "dinas@siput.id",
      passwordHash: guruHash,
      peran: "DINAS",
      aktif: true,
      wajibGantiPassword: false,
      guruId: null,
      siswaId: null,
      wilayahKabupaten: "Kota Yogyakarta",
    };
    accountsById.set(masterAccount.id, masterAccount);
    accountsById.set(dinasAccount.id, dinasAccount);
    sessionsByHash.set(createHash("sha256").update(masterToken).digest("hex"), {
      tokenHash: createHash("sha256").update(masterToken).digest("hex"),
      akunId: masterAccount.id,
      expiresAt: new Date(Date.now() + 3600_000),
      revokedAt: null,
    });
    sessionsByHash.set(createHash("sha256").update(dinasToken).digest("hex"), {
      tokenHash: createHash("sha256").update(dinasToken).digest("hex"),
      akunId: dinasAccount.id,
      expiresAt: new Date(Date.now() + 3600_000),
      revokedAt: null,
    });

    const masterSessionRes = await fetch(`${base}/api/auth/master/session`, {
      headers: { "x-test-host": mainHost, cookie: `armilla_session=${masterToken}; ${adminCookie}` },
    });
    assert.equal(masterSessionRes.status, 200);

    const dinasSessionRes = await fetch(`${base}/api/auth/dinas/session`, {
      headers: { "x-test-host": mainHost, cookie: `dinas_session=${dinasToken}; ${adminCookie}` },
    });
    assert.equal(dinasSessionRes.status, 200);

    // Login attempts on expired school return 403 TRIAL_EXPIRED when credentials match
    const expiredLogin = await fetch(`${base}/api/auth/sekolah/login`, {
      method: "POST",
      headers: {
        "x-test-host": "localhost:3000",
        origin: "https://localhost:3000",
        "content-type": "application/json",
        "x-vercel-forwarded-for": "198.51.100.13",
      },
      body: JSON.stringify({ email: "admin@trial-pkbm.sch.id", password: "trial-password-123" }),
    });
    assert.equal(expiredLogin.status, 403);
    const expiredLoginBody = await expiredLogin.json() as { error: string; code: string };
    assert.equal(expiredLoginBody.error, "TRIAL_EXPIRED");
    assert.equal(expiredLoginBody.code, "TENANT_EXPIRED");

    const expiredLmsLogin = await fetch(`${base}/api/auth/lms/login`, {
      method: "POST",
      headers: {
        "x-test-host": "localhost:3000",
        origin: "https://localhost:3000",
        "content-type": "application/json",
        "x-vercel-forwarded-for": "198.51.100.14",
      },
      body: JSON.stringify({ identitas: "tutor@trial-pkbm.sch.id", password: "guru-password-123", peran: "GURU" }),
    });
    assert.equal(expiredLmsLogin.status, 403);
    const expiredLmsLoginBody = await expiredLmsLogin.json() as { error: string; code: string };
    assert.equal(expiredLmsLoginBody.error, "TRIAL_EXPIRED");
    assert.equal(expiredLmsLoginBody.code, "TENANT_EXPIRED");

    // Logout on expired tenant subdomain MUST still work (204) and revoke DB session
    const schoolLogoutRes = await fetch(`${base}/api/auth/sekolah/logout`, {
      method: "POST",
      headers: {
        "x-test-host": trialHost,
        origin: `https://${trialHost}`,
        cookie: adminCookie,
      },
    });
    assert.equal(schoolLogoutRes.status, 204);

    const lmsLogoutRes = await fetch(`${base}/api/auth/lms/logout`, {
      method: "POST",
      headers: {
        "x-test-host": trialHost,
        origin: `https://${trialHost}`,
        cookie: lmsCookie,
      },
    });
    assert.equal(lmsLogoutRes.status, 204);

    // After logout, old admin cookie must be revoked (returns 401 instead of 403)
    const afterLogoutRes = await fetch(`${base}/api/auth/sekolah/session`, {
      headers: { "x-test-host": "localhost:3000", cookie: adminCookie },
    });
    assert.equal(afterLogoutRes.status, 401);
  } finally {
    server.close();
  }
});

test("standalone schoolTierRoutes enforces server-time trial expiry and allows active paid schools", async () => {
  process.env.DATABASE_URL = "postgresql://test:test@127.0.0.1:5432/test";
  const { prisma } = await import("./db.js");
  const { schoolTierRoutes } = await import("./school-tier-routes.js");

  let mockSchool: {
    id: string;
    nama: string;
    slug: string;
    npsn: string | null;
    status: "ACTIVE" | "SUSPENDED";
    plan: string;
    themeKey: string;
    expiresAt: Date | null;
    adminPhone: string | null;
    kelasStandarDibuat: boolean;
    createdAt: Date;
  } = {
    id: "school-tier-1",
    nama: "PKBM Tier Test",
    slug: "pkbm-tier-test",
    npsn: "P9911223",
    status: "ACTIVE",
    plan: "TRIAL",
    themeKey: "ocean",
    expiresAt: new Date(Date.now() - 10_000),
    adminPhone: null,
    kelasStandarDibuat: false,
    createdAt: new Date(),
  };

  Object.defineProperty(prisma.sekolah, "findUnique", {
    configurable: true,
    value: async () => mockSchool,
  });
  Object.defineProperty(prisma.platformSetting, "findUnique", {
    configurable: true,
    value: async () => ({ value: "ocean" }),
  });
  Object.defineProperty(prisma.siswa, "count", { configurable: true, value: async () => 12 });
  Object.defineProperty(prisma.guru, "count", { configurable: true, value: async () => 3 });
  Object.defineProperty(prisma.kelas, "count", { configurable: true, value: async () => 2 });
  Object.defineProperty(prisma.mapel, "count", { configurable: true, value: async () => 5 });
  Object.defineProperty(prisma.tahunAjaran, "count", { configurable: true, value: async () => 1 });

  const tierApp = express();
  tierApp.use(express.json());
  tierApp.use("/api/sekolah", schoolTierRoutes(async () => mockSchool.id));
  const server = tierApp.listen(0, "127.0.0.1");
  await once(server, "listening");

  try {
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const base = `http://127.0.0.1:${address.port}`;

    // Expired trial -> 403 TRIAL_EXPIRED
    const expiredRes = await fetch(`${base}/api/sekolah/pengaturan`);
    assert.equal(expiredRes.status, 403);
    const expiredJson = await expiredRes.json() as { error: string; code: string; message: string };
    assert.equal(expiredJson.error, "TRIAL_EXPIRED");
    assert.equal(expiredJson.code, "TENANT_EXPIRED");
    assert.ok(expiredJson.message.includes("Masa uji coba"));

    // Active paid PRO plan with null expiresAt -> 200 OK with serverTime & trialStatus
    mockSchool = { ...mockSchool, plan: "pro", expiresAt: null };
    const activeRes = await fetch(`${base}/api/sekolah/pengaturan`);
    assert.equal(activeRes.status, 200);
    const activeJson = await activeRes.json() as {
      serverTime: string;
      trialStatus: { isTrial: boolean; expired: boolean };
    };
    assert.ok(activeJson.serverTime);
    assert.equal(activeJson.trialStatus.isTrial, false);
    assert.equal(activeJson.trialStatus.expired, false);
  } finally {
    server.close();
  }
});

test("auto school slug generator normalizes PKBM names, appends sequential suffixes, and retries on P2002 race condition", async () => {
  assert.equal(generateSchoolBaseSlug("PKBM AL BAROKAH"), "albarokah");
  assert.equal(generateSchoolBaseSlug("  PKBM. Tunas-Bangsa 01! "), "tunasbangsa01");
  assert.equal(generateSchoolBaseSlug("Harapan Jaya"), "harapanjaya");
  assert.equal(generateSchoolBaseSlug("PKBM A"), "pkbma");

  assert.equal(pickNextAvailableSlug("albarokah", []), "albarokah");
  assert.equal(pickNextAvailableSlug("albarokah", ["albarokah"]), "albarokah1");
  assert.equal(pickNextAvailableSlug("albarokah", ["albarokah", "albarokah1"]), "albarokah2");
  assert.equal(pickNextAvailableSlug("admin", []), "admin1");

  const parsedAuto = parseTrialSignup({
    namaSekolah: "PKBM AL BAROKAH",
    npsn: "P9922334",
    namaKontak: "Ahmad",
    emailKontak: "admin@albarokah.sch.id",
    teleponKontak: "081234567890",
    password: "password-aman",
  });
  assert.equal(parsedAuto.ok, true);
  if (parsedAuto.ok) {
    assert.equal(parsedAuto.data.slug, "albarokah");
    assert.equal(parsedAuto.data.autoSlug, true);
  }

  const repoSlugs = new Set<string>(["albarokah", "albarokah1"]);
  const resolved = await resolveUniqueSchoolSlug(
    {
      findMany: async ({ where }) =>
        Array.from(repoSlugs)
          .filter((slug) => slug.startsWith(where.slug.startsWith))
          .map((slug) => ({ slug })),
      findUnique: async ({ where }) => (repoSlugs.has(where.slug) ? { id: where.slug } : null),
    },
    "albarokah",
  );
  assert.equal(resolved, "albarokah2");

  // Integration check on POST /api/pendaftaran-sekolah/coba-gratis without slug field
  process.env.DATABASE_URL = "postgresql://test:test@127.0.0.1:5432/test";
  process.env.NODE_ENV = "test";
  delete process.env.VERCEL;
  process.env.APP_ORIGIN = "https://pkbm.siput.id";
  process.env.LOGIN_RATE_LIMIT_SECRET = "cd".repeat(32);

  const { prisma } = await import("./db.js");
  const { default: app } = await import("./server.js");

  const schoolsBySlug = new Map<string, { id: string; nama: string; slug: string; npsn: string }>();
  const emails = new Set<string>();
  let simulateRaceOnce = false;

  Object.defineProperty(prisma.platformSetting, "findUnique", {
    configurable: true,
    value: async () => ({ value: "ocean" }),
  });
  Object.defineProperty(prisma.websiteSettings, "create", {
    configurable: true,
    value: async () => ({}),
  });
  Object.defineProperty(prisma.pendaftaranSekolah, "create", {
    configurable: true,
    value: async () => ({ id: "reg-auto-1" }),
  });
  Object.defineProperty(prisma.sekolah, "findMany", {
    configurable: true,
    value: async ({ where }: { where?: { slug?: { startsWith?: string } } }) => {
      const prefix = where?.slug?.startsWith ?? "";
      return Array.from(schoolsBySlug.values())
        .filter((s) => s.slug.startsWith(prefix))
        .map((s) => ({ slug: s.slug }));
    },
  });
  Object.defineProperty(prisma.sekolah, "findUnique", {
    configurable: true,
    value: async ({ where }: { where: { slug?: string; npsn?: string } }) => {
      if (where.slug) return schoolsBySlug.get(where.slug) ?? null;
      if (where.npsn) {
        for (const s of schoolsBySlug.values()) {
          if (s.npsn === where.npsn) return s;
        }
      }
      return null;
    },
  });
  Object.defineProperty(prisma.sekolah, "findFirst", {
    configurable: true,
    value: async ({ where }: { where?: { nama?: { equals?: string } } }) => {
      const target = where?.nama?.equals?.toLowerCase();
      if (!target) return null;
      for (const s of schoolsBySlug.values()) {
        if (s.nama.toLowerCase() === target) return s;
      }
      return null;
    },
  });
  Object.defineProperty(prisma.akun, "findUnique", {
    configurable: true,
    value: async ({ where }: { where: { email?: string } }) =>
      where.email && emails.has(where.email) ? { id: where.email } : null,
  });
  Object.defineProperty(prisma, "$transaction", {
    configurable: true,
    value: async (fn: (tx: object) => Promise<unknown>) =>
      fn({
        sekolah: {
          create: async ({ data }: { data: { nama: string; slug: string; npsn: string; plan: string; status: string; expiresAt: Date } }) => {
            if (simulateRaceOnce) {
              simulateRaceOnce = false;
              schoolsBySlug.set(data.slug, { id: "raced-school", nama: "PKBM Raced", slug: data.slug, npsn: "P9900000" });
              const err = Object.assign(new Error("Unique constraint failed on the fields: (`slug`)"), {
                code: "P2002",
                meta: { target: ["slug"] },
              });
              throw err;
            }
            const rec = {
              id: `school-auto-${schoolsBySlug.size + 1}`,
              nama: data.nama,
              slug: data.slug,
              npsn: data.npsn,
              plan: data.plan,
              status: data.status,
              expiresAt: data.expiresAt,
            };
            schoolsBySlug.set(rec.slug, rec);
            return rec;
          },
        },
        akun: {
          create: async ({ data }: { data: { email: string } }) => {
            emails.add(data.email);
            return { id: `akun-${emails.size}` };
          },
        },
      }),
  });

  const server = express()
    .use((req, _res, next) => {
      if (req.get("x-test-host")) req.headers.host = req.get("x-test-host");
      next();
    })
    .use(app)
    .listen(0, "127.0.0.1");
  await once(server, "listening");

  try {
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const base = `http://127.0.0.1:${address.port}`;
    const postSignup = (payload: Record<string, unknown>, ip: string) =>
      fetch(`${base}/api/pendaftaran-sekolah/coba-gratis`, {
        method: "POST",
        headers: {
          "x-test-host": "pkbm.siput.id",
          origin: "https://pkbm.siput.id",
          "content-type": "application/json",
          "x-vercel-forwarded-for": ip,
        },
        body: JSON.stringify(payload),
      });

    // 1. First signup -> albarokah.pkbm.siput.id
    const res1 = await postSignup(
      {
        namaSekolah: "PKBM AL BAROKAH",
        npsn: "P9933001",
        namaKontak: "Admin 1",
        emailKontak: "admin1@albarokah.sch.id",
        teleponKontak: "081234560001",
        password: "password-aman-1",
      },
      "198.51.100.31",
    );
    assert.equal(res1.status, 201);
    const body1 = (await res1.json()) as { subdomain: string; portalUrl: string; sekolah: { slug: string } };
    assert.equal(body1.sekolah.slug, "albarokah");
    assert.equal(body1.subdomain, "albarokah.pkbm.siput.id");
    assert.equal(body1.portalUrl, "https://albarokah.pkbm.siput.id");

    // 2. Second signup with colliding base slug -> albarokah1.pkbm.siput.id
    const res2 = await postSignup(
      {
        namaSekolah: "PKBM AL-BAROKAH",
        npsn: "P9933002",
        namaKontak: "Admin 2",
        emailKontak: "admin2@albarokah.sch.id",
        teleponKontak: "081234560002",
        password: "password-aman-2",
      },
      "198.51.100.32",
    );
    assert.equal(res2.status, 201);
    const body2 = (await res2.json()) as { subdomain: string; sekolah: { slug: string } };
    assert.equal(body2.sekolah.slug, "albarokah1");
    assert.equal(body2.subdomain, "albarokah1.pkbm.siput.id");

    // 3. Third signup with simulated concurrent P2002 race on albarokah2 -> retries and succeeds with albarokah3
    simulateRaceOnce = true;
    const res3 = await postSignup(
      {
        namaSekolah: "Al Barokah",
        npsn: "P9933003",
        namaKontak: "Admin 3",
        emailKontak: "admin3@albarokah.sch.id",
        teleponKontak: "081234560003",
        password: "password-aman-3",
      },
      "198.51.100.33",
    );
    assert.equal(res3.status, 201);
    const body3 = (await res3.json()) as { subdomain: string; sekolah: { slug: string } };
    assert.equal(body3.sekolah.slug, "albarokah3");
    assert.equal(body3.subdomain, "albarokah3.pkbm.siput.id");
  } finally {
    server.close();
  }
});
