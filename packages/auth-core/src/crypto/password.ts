import { randomBytes, randomInt, scrypt, timingSafeEqual } from "node:crypto";
import { VERIFICATION_CODE_LENGTH } from "../policy";

export const SCRYPT_HASH_PATTERN = /^scrypt\$16384\$8\$1\$([A-Za-z0-9_-]{22})\$([A-Za-z0-9_-]{86})$/;

/**
 * Hashes a value with a fresh scrypt salt.
 * 1. Derive a digest from the value and salt.
 * 2. Encode the parameters, salt, and digest.
 */
export async function hashValue(value: string) {
  // STEP 1: Derive the digest from a fresh salt.
  const salt = randomBytes(16);
  const digest = await new Promise<Buffer>((resolve, reject) => {
    scrypt(value, salt, 64, { N: 16384, r: 8, p: 1 }, (error, key) => (error ? reject(error) : resolve(key)));
  });
  // STEP 2: Preserve the existing password hash format.
  return `scrypt$16384$8$1$${salt.toString("base64url")}$${digest.toString("base64url")}`;
}

/**
 * Checks a value against a stored scrypt hash.
 * 1. Decode the salt and expected digest from the stored hash.
 * 2. Derive and compare the candidate digest.
 */
export async function verifyValue(value: string, storedHash: string): Promise<boolean> {
  // STEP 1: Decode the stored hash or reject an unsupported format.
  const match = SCRYPT_HASH_PATTERN.exec(storedHash);
  if (!match) throw new Error("Unsupported password hash format.");
  const salt = Buffer.from(match[1], "base64url");
  const expected = Buffer.from(match[2], "base64url");

  // STEP 2: Derive the candidate and compare the bytes.
  const actual = await new Promise<Buffer>((resolve, reject) => {
    scrypt(value, salt, expected.length, { N: 16384, r: 8, p: 1 }, (error, key) => (error ? reject(error) : resolve(key)));
  });
  return timingSafeEqual(actual, expected);
}

export function create_random(value: number = VERIFICATION_CODE_LENGTH): string {
  return randomInt(0, 10 ** VERIFICATION_CODE_LENGTH).toString().padStart(value, "0");
}
