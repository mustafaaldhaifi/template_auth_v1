import { randomBytes, randomUUID } from "node:crypto";
import { decrypt, encrypt } from "./crypto";
import {
  checkSigningKeyMonth,
  read_all_signin_keys,
  RedisWriteMonthly,
} from "./redis";

/**
 * Creates a signing key for a UTC month if none exists.
 * 1. Check whether the month already has a key.
 * 2. Encrypt and atomically store a new key when absent.
 */
async function createSigningKeyForMonth(
  monthId: string,
): Promise<string | undefined> {
  // STEP 1: Check the existing monthly keys.
  const monthExists = await checkSigningKeyMonth(monthId);
  if (monthExists) return;

  // STEP 2: Encrypt and store the new key without replacing a concurrent write.
  const signingKey = randomBytes(32).toString("hex");
  const encoded = Buffer.from(
    JSON.stringify(encrypt(signingKey)),
    "utf8",
  ).toString("base64");
  const id = await RedisWriteMonthly(
    monthId,
    `${monthId}_${randomUUID()}`,
    encoded,
  );
  return id === null ? undefined : signingKey;
}

/**
 * Creates a signing key for the selected month.
 * 1. Select the current month or the next month in the final hour.
 * 2. Identify the selected month and create its key if missing.
 */
export async function add_signin_key() {
  // STEP 1: Select the month and calculate its Unix timestamps.
  const currentDate = new Date();
  const year = currentDate.getUTCFullYear();
  const month = currentDate.getUTCMonth();
  const nextMonthStart = Date.UTC(year, month + 1, 1);
  const keyMonth =
    nextMonthStart - currentDate.getTime() <= 60 * 60 * 1000
      ? month + 1
      : month;

  // STEP 2: Identify the selected month.
  const monthId = new Date(Date.UTC(year, keyMonth, 1))
    .toISOString()
    .slice(0, 7);
  return createSigningKeyForMonth(monthId);
}

/**
 * Retrieves a signing key by UUID or for the current UTC month.
 * 1. Read or create the current month's key when no ID is supplied.
 * 2. Otherwise, validate the ID and decrypt its stored key.
 */
export async function get_signin_key(): Promise<string> {
  const month = new Date().toISOString().slice(0, 7);
  const existing = await get_signin_key_by_date(month);
  if (existing !== null) return existing;

  await createSigningKeyForMonth(month);
  const created = await get_signin_key_by_date(month);
  if (created === null)
    throw new Error(`Signing key for ${month} was not created.`);
  return created;
}

/**
 * Retrieves the signing key stored for a UTC month.
 * 1. Validate the month and find its identifier.
 * 2. Decrypt the value already fetched from Redis.
 */
export async function get_signin_key_by_date(
  month: string,
): Promise<string | null> {
  // STEP 1: Find exactly one key for the requested month.
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    throw new Error("Date must be in YYYY-MM format.");
  }
  const keys = await read_all_signin_keys();
  const ids = Object.keys(keys).filter((id) => id.startsWith(`${month}_`));
  if (ids.length === 0) return null;
  if (ids.length > 1)
    throw new Error(`More than one signing key exists for ${month}.`);

  // STEP 2: Decode the matching value without fetching it again.
  const encrypted = JSON.parse(Buffer.from(keys[ids[0]], "base64").toString("utf8"));
  const plaintext = decrypt(encrypted);
  const signingKey = /^[0-9a-f]{64}$/i.test(plaintext)
    ? plaintext
    : (JSON.parse(plaintext) as { JWT_KEY: string }).JWT_KEY;
  if (typeof signingKey !== "string" || !/^[0-9a-f]{64}$/i.test(signingKey)) {
    throw new Error("Stored signing key is invalid.");
  }
  return signingKey;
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
  const encrypted = JSON.parse(Buffer.from(keys[ids[0]], "base64").toString("utf8"));
  const plaintext = decrypt(encrypted);
  const signingKey = /^[0-9a-f]{64}$/i.test(plaintext)
    ? plaintext
    : (JSON.parse(plaintext) as { JWT_KEY: string }).JWT_KEY;
  if (typeof signingKey !== "string" || !/^[0-9a-f]{64}$/i.test(signingKey)) {
    throw new Error("Stored signing key is invalid.");
  }
  return signingKey;
}
