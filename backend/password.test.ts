import { strict as assert } from "node:assert";
import { test } from "node:test";
import { DEFAULT_ACCOUNT_PASSWORD, DEFAULT_STUDENT_PASSWORD, generateTemporaryPassword, hashPassword, isStandardPasswordHash, isValidPasswordLength, verifyPassword } from "./password.js";

test("temporary passwords use 144 random bits and URL-safe characters", () => {
  const first = generateTemporaryPassword();
  const second = generateTemporaryPassword();
  assert.match(first, /^[A-Za-z0-9_-]{24}$/);
  assert.match(second, /^[A-Za-z0-9_-]{24}$/);
  assert.notEqual(first, second);
});

test("default student and teacher account password is 123456 and satisfies length validation and hashing", async () => {
  assert.equal(DEFAULT_STUDENT_PASSWORD, "123456");
  assert.equal(DEFAULT_ACCOUNT_PASSWORD, "123456");
  assert.equal(isValidPasswordLength(DEFAULT_ACCOUNT_PASSWORD), true);
  const hashed = await hashPassword(DEFAULT_ACCOUNT_PASSWORD);
  assert.notEqual(hashed, DEFAULT_ACCOUNT_PASSWORD);
  assert.equal(await verifyPassword("123456", hashed), true);
  assert.equal(await verifyPassword("654321", hashed), false);
});

test("master password length must be between 6 and 1024 characters", () => {
  assert.equal(isValidPasswordLength("a".repeat(5)), false);
  assert.equal(isValidPasswordLength("a".repeat(6)), true);
  assert.equal(isValidPasswordLength("a".repeat(1024)), true);
  assert.equal(isValidPasswordLength("a".repeat(1025)), false);
});

test("password hashes are salted and validate only the original password", async () => {
  const first = await hashPassword("kata sandi untuk pengujian");
  const second = await hashPassword("kata sandi untuk pengujian");
  assert.notEqual(first, second);
  assert.equal(await verifyPassword("kata sandi untuk pengujian", first), true);
  assert.equal(await verifyPassword("kata sandi berbeda", first), false);
  assert.equal(await verifyPassword("kata sandi untuk pengujian", "invalid"), false);
  assert.equal(isStandardPasswordHash(first), true);
  for (const invalid of [first + "\n", first + "$extra", first.toUpperCase(), "invalid"]) {
    assert.equal(isStandardPasswordHash(invalid), false);
    assert.equal(await verifyPassword("kata sandi untuk pengujian", invalid), false);
  }
});
