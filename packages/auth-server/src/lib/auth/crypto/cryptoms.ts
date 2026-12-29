import { decrypt as decryptWithKey, encrypt as encryptWithKey } from "@mustafaaldhaifi/auth-core/crypto/encryption";
import { loadEnvConfig } from "@next/env";

export { create_random, hashValue, SCRYPT_HASH_PATTERN, verifyValue } from "@mustafaaldhaifi/auth-core/crypto/password";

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

export function encrypt(text: string) {
  return encryptWithKey(getEncryptionKey(), text);
}

export function decrypt(value: Parameters<typeof decryptWithKey>[1]) {
  return decryptWithKey(getEncryptionKey(), value);
}
