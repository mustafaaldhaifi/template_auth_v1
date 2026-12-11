import { randomBytes, randomUUID } from "node:crypto";
import { decrypt, encrypt } from "./crypto";
import {
  read_all_signin_keys,
  write,
} from "./redis";

let signing_key:Record<string, string> | null = null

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
 * 2. Encrypt and atomically store a new key when absent.
 */
async function createSigningKeyForMonth(
  monthId: string,
): Promise<string | undefined> {
  const signingKey = randomBytes(32).toString("hex");
  const encoded = Buffer.from(
    JSON.stringify(encrypt(signingKey)),
    "utf8",
  ).toString("base64");
  const id = await write(
    monthId,
    `${monthId}_${randomUUID()}`,
    encoded,
  );
  return id === null ? undefined : signingKey;
}

/**
 * Retrieves the current UTC month's signing key.
 * 1. Return its stored key when present.
 * 2. Create it if absent, or read the key created by a concurrent request.
 */
export async function get_signin_key(): Promise<string> {
  // STEP 1: Read the current month's existing key.
  if (signing_key !== null) {
    
  }

  // STEP 1: Read the current month's existing key.
  const month = new Date().toISOString().slice(0, 7);
  const existing = await get_signin_key_by_date(month);
  if (existing !== null) return existing;

  // STEP 2: Return the new key, or read a concurrent request's key.
  const created = await createSigningKeyForMonth(month);
  if (created !== undefined) return created;
  throw new Error(`Signing key for ${month} was not created.`);
}

/**
 * Retrieves the signing key stored for a UTC month.
 * 1. Validate the month and find its identifier.
 * 2. Decrypt the value already fetched from Redis.
 */
async function get_signin_key_by_date(month: string): Promise<string | null> {
  // STEP 1: Find exactly one key for the requested month.
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    throw new Error("Date must be in YYYY-MM format.");
  }
  const keys = await read_all_signin_keys();
  console.log(keys);

  const ids = Object.keys(keys).filter((id) => id.startsWith(`${month}_`));
  if (ids.length === 0) return null;
  if (ids.length > 1)
    throw new Error(`More than one signing key exists for ${month}.`);

  // STEP 2: Decode the matching value without fetching it again.
  return decryptSigningKey(keys[ids[0]]);
}

/**
 * Retrieves a signing key by its UUID portion.
 * 1. Validate the UUID and locate its monthly identifier.
 * 2. Decrypt the value already fetched from Redis.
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
  const keys = await read_all_signin_keys();
  const ids = Object.keys(keys).filter((id) =>
    id.toLowerCase().endsWith(`_${uuid.toLowerCase()}`),
  );
  if (ids.length === 0)
    throw new Error(`Signing key UUID ${uuid} was not found.`);
  if (ids.length > 1)
    throw new Error(`Signing key UUID ${uuid} is not unique.`);

  // STEP 2: Decode the matching value without fetching it again.
  return decryptSigningKey(keys[ids[0]]);
}
