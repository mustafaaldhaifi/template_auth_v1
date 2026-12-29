import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Encrypt text using the supplied key and AES-256-GCM.
 * 1. Initialize the cipher with a fresh IV.
 * 2. Encrypt and return the ciphertext, IV and authentication tag.
 */
export function encrypt(key: Buffer, text: string) {
  // STEP 1: Use a fresh IV for every encryption.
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
 * 1. Initialize the decipher with the supplied key, IV and authentication tag.
 * 2. Verify the tag and return the plaintext, throwing if authentication fails.
 */
export function decrypt(key: Buffer, value: { iv: string; ciphertext: string; tag: string }) {
  // STEP 1: Decode the stored IV and tag using the existing format.
  const decipher = createDecipheriv(
    "aes-256-gcm", key, Buffer.from(value.iv, "base64"),
  );
  decipher.setAuthTag(Buffer.from(value.tag, "base64"));

  // STEP 2: final verifies authentication before any plaintext is returned.
  return Buffer.concat([
    decipher.update(Buffer.from(value.ciphertext, "base64")),
    decipher.final(),
  ]).toString("utf8");
}
