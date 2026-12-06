import { strict as assert } from "node:assert";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { findStudentLoginCandidates } from "./student-login.js";

test("student identifiers are tenant-scoped and ambiguous matches are rejected by the caller", {
  skip: !process.env.STUDENT_LOGIN_TEST_DATABASE_URL,
}, async () => {
  const pool = new Pool({ connectionString: process.env.STUDENT_LOGIN_TEST_DATABASE_URL, max: 1 });
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
  try {
    await pool.query('CREATE TEMP TABLE "Siswa" ("id" text, "nisn" text)');
    await pool.query('CREATE TEMP TABLE "Akun" ("id" text, "siswaId" text, "sekolahId" text, "peran" text, "email" text, "passwordHash" text)');
    await pool.query(`INSERT INTO "Siswa" VALUES ('s1', '  AbC123  '), ('s2', 'abc123'), ('s3', 'n333')`);
    const standardHash = `scrypt$${"a".repeat(32)}$${"b".repeat(128)}`;
    await pool.query(`INSERT INTO "Akun" VALUES
      ('a1', 's1', 'school-1', 'SISWA', '  Murid@siswa.armilla.local ', $1),
      ('a2', 's2', 'school-2', 'SISWA', 'a2@example.invalid', $2),
      ('a3', 's3', 'school-1', 'SISWA', 'other@example.invalid', $3)`,
    [standardHash, `${standardHash}\n`, "invalid"]);

    assert.deepEqual(await findStudentLoginCandidates(prisma, " ABC123 ", "school-1"), [{ id: "a1" }]);
    assert.deepEqual(await findStudentLoginCandidates(prisma, "MURID", "school-1"), [{ id: "a1" }]);
    assert.deepEqual(await findStudentLoginCandidates(prisma, "murid", "school-2"), []);
    assert.deepEqual(await findStudentLoginCandidates(prisma, "other", "school-1"), []);
    assert.deepEqual(await findStudentLoginCandidates(prisma, " ", "school-1"), []);
    assert.equal((await findStudentLoginCandidates(prisma, "abc123", null)).length, 2);

    const hashAudit = await readFile(new URL("./audit-student-password-hashes.sql", import.meta.url), "utf8");
    const hashResults = await pool.query(hashAudit);
    assert.deepEqual(hashResults.rows.map((row) => row.akunId).sort(), ["a2", "a3"]);
    assert.deepEqual(Object.keys(hashResults.rows[0]).sort(), ["akunId", "sekolahId", "siswaId"]);

    await pool.query(`UPDATE "Akun" SET "sekolahId" = 'school-1' WHERE "id" = 'a2'`);
    await pool.query(`UPDATE "Siswa" SET "nisn" = 'MuRiD' WHERE "id" = 's3'`);
    assert.equal((await findStudentLoginCandidates(prisma, "abc123", "school-1")).length, 2);
    assert.equal((await findStudentLoginCandidates(prisma, "murid", "school-1")).length, 2);
    const duplicateAudit = await readFile(new URL("./audit-student-login-duplicates.sql", import.meta.url), "utf8");
    const duplicateResults = await pool.query(duplicateAudit);
    assert.deepEqual(duplicateResults.rows.map((row) => row.akunIds.join(",")).sort(), ["a1,a2", "a1,a3"]);
    assert.deepEqual(Object.keys(duplicateResults.rows[0]).sort(), ["akunIds", "jumlahAkun", "sekolahId"]);
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
});
