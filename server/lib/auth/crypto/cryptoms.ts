import { SERVER_CONFIG } from "../../config/constants";
import { createCipheriv, createDecipheriv, randomBytes, randomInt, scrypt, timingSafeEqual } from "node:crypto";
import { loadEnvConfig } from "@next/env";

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

export function create_random(value: number = SERVER_CONFIG.verification.codeLength): string {
  return randomInt(0, 10 ** SERVER_CONFIG.verification.codeLength).toString().padStart(value, "0");
}

let encryptionKey: Buffer | undefined;

/**
 * Load the encryption key without requiring it for password hashing.
 * 1. Reuse the validated key or load the server environment on first encryption use.
 * 2. Require a 32-byte key before caching it.
 */
function getEncryptionKey(): Buffer {
  // STEP 1: Initialize only when encrypt or decrypt needs the key.
  if (encryptionKey) return encryptionKey;
  loadEnvConfig(process.cwd());

  // STEP 2: Preserve the existing key format and validation.
  const serverKey = process.env.SERVER_KEY;
  if (!serverKey) throw new Error("SERVER_KEY is not configured");
  const key = Buffer.from(serverKey, "base64");
  if (key.length !== 32) throw new Error("Encryption key must be 32 bytes");
  encryptionKey = key;
  return key;
}

/**
 * Encrypt text using the server key and AES-256-GCM.
 * 1. Initialize the cipher with a fresh IV.
 * 2. Encrypt and return the ciphertext, IV and authentication tag.
 */
export function encrypt(text: string) {
  // STEP 1: Use a fresh IV for every encryption.
  const key = getEncryptionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);

  // STEP 2: Preserve the stored base64 payload format.
  const ciphertext = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return {
    iv: iv.toString("base64"),
    ciphertext: ciphertext.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
  };
}

/**
 * Decrypt and authenticate a stored AES-256-GCM payload.
 * 1. Initialize the decipher with the server key, IV and authentication tag.
 * 2. Verify the tag and return the plaintext, throwing if authentication fails.
 */
export function decrypt(value: { iv: string; ciphertext: string; tag: string }) {
  // STEP 1: Decode the stored IV and tag using the existing format.
  const decipher = createDecipheriv(
    "aes-256-gcm", getEncryptionKey(), Buffer.from(value.iv, "base64"),
  );
  decipher.setAuthTag(Buffer.from(value.tag, "base64"));

  // STEP 2: final verifies authentication before any plaintext is returned.
  return Buffer.concat([
    decipher.update(Buffer.from(value.ciphertext, "base64")),
    decipher.final(),
  ]).toString("utf8");
}
