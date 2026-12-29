import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { loadEnvConfig } from "@next/env";

export { create_random, hashValue, SCRYPT_HASH_PATTERN, verifyValue } from "@musta/auth-core/crypto/password";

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
