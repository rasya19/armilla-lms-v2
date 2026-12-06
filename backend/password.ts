import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "crypto";
import { promisify } from "util";

const scrypt = promisify(scryptCallback);

export const DEFAULT_STUDENT_PASSWORD = "123456";
export const DEFAULT_ACCOUNT_PASSWORD = "123456";

export function generateTemporaryPassword(): string {
  return randomBytes(18).toString("base64url");
}

export function isValidPasswordLength(password: string): boolean {
  return password.length >= 6 && password.length <= 1024;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const key = await scrypt(password, salt, 64) as Buffer;
  return `scrypt$${salt}$${key.toString("hex")}`;
}

export function isStandardPasswordHash(stored: string): boolean {
  return stored.length === 168 && /^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/.test(stored);
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  if (!isStandardPasswordHash(stored)) return false;
  const [, salt, hash] = stored.split("$");
  const expected = Buffer.from(hash, "hex");
  const actual = await scrypt(password, salt, 64) as Buffer;
  return timingSafeEqual(actual, expected);
}
