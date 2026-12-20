import { randomBytes, randomUUID } from "node:crypto";
import { decrypt, encrypt } from "../crypto/cryptoms";
import {
  read_all_signin_keys,
  write,
} from "./redis";

const signing_key = new Map<string, string>();
type SigningKey = { id: string; value: string };

function signingKeyResult(redisKey: string, value: string): SigningKey {
  const match = /_([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(redisKey);
  if (!match) throw new Error("Stored signing key ID is invalid.");
  return { id: match[1], value };
}

/**
 * Decodes and validates a stored signing key.
 * 1. Decode the encrypted Redis value and decrypt it.
 * 2. Support the current hex format and older JSON values.
 */
function decryptSigningKey(value: string): string {
  // STEP 1: Decode and decrypt the stored value.
  const encrypted = JSON.parse(Buffer.from(value, "base64").toString("utf8"));
  const plaintext = decrypt(encrypted);

  // STEP 2: Extract and validate the hex signing key.
  const signingKey = /^[0-9a-f]{64}$/i.test(plaintext)
    ? plaintext
    : (JSON.parse(plaintext) as { JWT_KEY: string }).JWT_KEY;
  if (typeof signingKey !== "string" || !/^[0-9a-f]{64}$/i.test(signingKey)) {
    throw new Error("Stored signing key is invalid.");
  }
  return signingKey;
}

/**
 * Creates a signing key for a UTC month if none exists.
 * 1. Check whether the month already has a key.
 * 2. Atomically store a new key or use the one another request stored.
 */
async function createSigningKeyForMonth(
  monthId: string,
): Promise<SigningKey> {
  const signingKey = randomBytes(32).toString("hex");
  const encoded = Buffer.from(
    JSON.stringify(encrypt(signingKey)),
    "utf8",
  ).toString("base64");
  const stored = await write(
    monthId,
    `${monthId}_${randomUUID()}`,
    encoded,
  );
  // NOTE: Redis may return another request's value; only cache the accepted key.
  const acceptedKey = decryptSigningKey(stored.value);
  signing_key.set(stored.redisKey, acceptedKey);
  return signingKeyResult(stored.redisKey, acceptedKey);
}

/**
 * Retrieves the current UTC month's signing key.
 * 1. Reuse the cached key for the current month.
 * 2. Read or create it, accepting a concurrent request's key atomically.
 */
export async function get_signin_key(): Promise<SigningKey> {
  // STEP 1: Reuse the month's cached key.
  const now = new Date();
  const month = now.toISOString().slice(0, 7);
  const cached = [...signing_key.entries()].find(([id]) => id.startsWith(`signing_keys:${month}_`));
  if (cached) return signingKeyResult(cached[0], cached[1]);
  // STEP 2: Read or create the month's key.
  const existing = await get_signin_key_by_date(month);
  if (existing !== null) return existing;

  return createSigningKeyForMonth(month);
}

/**
 * Retrieves the signing key stored for a UTC month.
 * 1. Validate the month and check the cache before reading Redis.
 * 2. Decrypt and cache the value when Redis supplies it.
 */
async function get_signin_key_by_date(month: string): Promise<SigningKey | null> {
  // STEP 1: Find exactly one key for the requested month.
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    throw new Error("Date must be in YYYY-MM format.");
  }
  const cached = [...signing_key.entries()].filter(([id]) => id.startsWith(`signing_keys:${month}_`));
  if (cached.length > 1) throw new Error(`More than one signing key exists for ${month}.`);
  if (cached.length === 1) return signingKeyResult(cached[0][0], cached[0][1]);
  const keys = await read_all_signin_keys();

  const ids = Object.keys(keys).filter((id) => id.startsWith(`${month}_`));
  if (ids.length === 0) return null;
  if (ids.length > 1)
    throw new Error(`More than one signing key exists for ${month}.`);

  // STEP 2: Decode the matching value without fetching it again.
  const signingKey = decryptSigningKey(keys[ids[0]]);
  const redisKey = `signing_keys:${ids[0]}`;
  signing_key.set(redisKey, signingKey);
  return signingKeyResult(redisKey, signingKey);
}

/**
 * Retrieves a signing key by its UUID portion.
 * 1. Validate the UUID and check the cache before reading Redis.
 * 2. Decrypt and cache the value when Redis supplies it.
 */
export async function get_signin_key_by_uuid(uuid: string): Promise<string> {
  // STEP 1: Locate exactly one key matching the UUID.
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      uuid,
    )
  ) {
    throw new Error("Signing key UUID is invalid.");
  }
  const cached = [...signing_key.entries()].filter(([id]) =>
    id.toLowerCase().endsWith(`_${uuid.toLowerCase()}`),
  );
  if (cached.length > 1) throw new Error(`Signing key UUID ${uuid} is not unique.`);
  if (cached.length === 1) return cached[0][1];
  const keys = await read_all_signin_keys();
  const ids = Object.keys(keys).filter((id) =>
    id.toLowerCase().endsWith(`_${uuid.toLowerCase()}`),
  );
  if (ids.length === 0)
    throw new Error(`Signing key UUID ${uuid} was not found.`);
  if (ids.length > 1)
    throw new Error(`Signing key UUID ${uuid} is not unique.`);

  // STEP 2: Decode the matching value without fetching it again.
  const signingKey = decryptSigningKey(keys[ids[0]]);
  signing_key.set(`signing_keys:${ids[0]}`, signingKey);
  return signingKey;
}
