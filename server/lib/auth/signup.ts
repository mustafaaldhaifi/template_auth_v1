import {
  createHmac,
  randomInt,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import nodemailer from "nodemailer";
import { hashValue } from "../crypto/cryptoms";
import { emailExists, getDb } from "../db/neon/db";
import { getRedis } from "../redis/redis-client";

const secret = () => {
  if (!process.env.PASSWORD_RESET_CODE_SECRET)
    throw new Error("PASSWORD_RESET_CODE_SECRET is not configured.");
  return process.env.PASSWORD_RESET_CODE_SECRET;
};
const codeHash = (
  id: string,
  identifier: string,
  code: string,
  type = "signup",
) =>
  createHmac("sha256", secret())
    .update(`${type}:${id}:${identifier}:${code}`)
    .digest("hex");

/**
 * Resolves the stored device ID for a registration request.
 * 1. Validate the platform and installation ID.
 * 2. Find the matching device and ensure its ID fits sent_codes.device_id.
 */
export async function getSignupDeviceId(installation: unknown) {
  const [device] =
    await getDb()`SELECT id FROM devices WHERE intallation_id = ${installation} LIMIT 1`;
  const id = Number(device?.id);
  return Number.isSafeInteger(id) && id > 0 && id <= 2147483647 ? id : null;
}

/**
 * Saves a sent code with a five-minute expiry and returns its UUID.
 * 1. Validate and normalize the lookup values.
 * 2. Store the keyed code hash and optional payload.
 */
export async function saveSentCode(
  identifier: string,
  deviceId: number,
  type: string,
  code: string,
  payload?: Record<string, unknown>,
): Promise<string> {
  // STEP 1: Require values that can be checked by isSentCodeValid.
  if (
    !identifier.trim() ||
    !type.trim() ||
    !/^\d{6}$/.test(code) ||
    !Number.isSafeInteger(deviceId) ||
    deviceId < 1 ||
    deviceId > 2147483647
  )
    throw new Error("Invalid sent code details.");
  const key =
    type === "signup" ? identifier.trim().toLowerCase() : identifier.trim();
  const id = randomUUID();

  // STEP 2: Store only the hash, never the plain code.
  await getDb()`INSERT INTO sent_codes (id, hash_code, expire_after, identifier, device_id, type, payload)
    VALUES (${id}, ${codeHash(id, key, code, type)}, (now() AT TIME ZONE 'UTC') + interval '5 minutes',
            ${key}, ${deviceId}, ${type}, ${JSON.stringify(payload ?? null)}::json)`;
  return id;
}

/** Returns a sent code when its ID, identifier, payload fields, type, and device match. */
export async function get_sent_code(
  id: string,
  identifier: string,
  payload: Record<string, unknown> | null,
  type: string,
  device_id: number,
): Promise<{
  id: string;
  identifier: string;
  payload: Record<string, unknown> | null;
  type: string;
  expire_after: Date | string;
  used: boolean;
} | null> {
  const key = type === "signup" ? identifier.trim().toLowerCase() : identifier.trim();
  const [row] = await getDb()`SELECT id, identifier, payload, type,
      expire_after AT TIME ZONE 'UTC' AS expire_after, used
    FROM sent_codes WHERE id = ${id} AND identifier = ${key} AND device_id = ${device_id}
      AND payload::jsonb @> ${JSON.stringify(payload)}::jsonb AND type = ${type}
    LIMIT 1`;
  return (
    (row as
      | {
          id: string;
          identifier: string;
          payload: Record<string, unknown> | null;
          type: string;
          expire_after: Date | string;
          used: boolean;
        }
      | undefined) ?? null
  );
}

/**
 * Replaces an expired, unused code in its existing row.
 * 1. Normalize the identifier used to hash the code.
 * 2. Atomically update its hash and expiry if it is still unused.
 */
export async function renewSentCode(
  id: string,
  identifier: string,
  deviceId: number,
  type: string,
  code: string,
): Promise<boolean> {
  // STEP 1: Derive the new hash with the same ID and normalized identifier.
  const key = type === "signup" ? identifier.trim().toLowerCase() : identifier.trim();
  const hash = codeHash(id, key, code, type);

  // STEP 2: Claim the expired row once, even under concurrent requests.
  const [updated] = await getDb()`UPDATE sent_codes
    SET hash_code = ${hash}, expire_after = (now() AT TIME ZONE 'UTC') + interval '5 minutes',
        updated_at = now() AT TIME ZONE 'UTC'
    WHERE id = ${id} AND identifier = ${key} AND device_id = ${deviceId} AND type = ${type}
      AND used = false AND expire_after <= now() AT TIME ZONE 'UTC'
    RETURNING id`;
  return updated !== undefined;
}

/** Expires a code whose email could not be delivered so it can be retried. */
export async function expireSentCode(id: string): Promise<void> {
  await getDb()`UPDATE sent_codes SET expire_after = now() AT TIME ZONE 'UTC'
    WHERE id = ${id} AND used = false`;
}

/**
 * Creates and emails a short-lived signup code without creating the user.
 * 1. Reject existing accounts and throttle new code requests.
 * 2. Save only hashes and pending user data, then send the code by SMTP.
 */
export async function startSignup(
  firstName: string,
  lastName: string,
  email: string,
  password: string,
  deviceId: number,
) {
  // STEP 1: Check account existence and limit resend frequency.
  const sql = getDb();
  if (await emailExists(email)) return { status: "exists" } as const;
  const redis = await getRedis();
  const cooldown = `signup:send:${createHmac("sha256", secret()).update(email).digest("hex")}`;
  if (!(await redis.set(cooldown, "1", { NX: true, EX: 60 })))
    return { status: "rate_limited" } as const;

  // STEP 2: Persist the pending signup and deliver its one-time code.
  const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
  const payload = {
    first_name: firstName,
    last_name: lastName,
    password_hash: await hashValue(password),
  };
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM } = process.env;
  if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASS || !SMTP_FROM)
    throw new Error("SMTP is not configured.");
  const id = await saveSentCode(email, deviceId, "signup", code, payload);
  try {
    await nodemailer
      .createTransport({
        host: SMTP_HOST,
        port: Number(SMTP_PORT),
        secure: Number(SMTP_PORT) === 465,
        requireTLS: Number(SMTP_PORT) !== 465,
        auth: { user: SMTP_USER, pass: SMTP_PASS },
      })
      .sendMail({
        from: SMTP_FROM,
        to: email,
        subject: "رمز تأكيد التسجيل",
        text: `رمز التحقق: ${code}\nصالح لمدة 5 دقائق.`,
      });
  } catch {
    await sql`UPDATE sent_codes SET used = true WHERE id = ${id}`;
    return { status: "send_failed" } as const;
  }
  return { status: "sent", code_id: id } as const;
}

/**
 * Checks whether the latest sent code is present, unused, and unexpired.
 * 1. Find the latest created or renewed code for the identifier, device, and type.
 * 2. Compare the code only when provided.
 * 3. Check the expiration date after fetching it.
 */
export async function isSentCodeValid(
  identifier: string,
  deviceId: number,
  type: string,
  code?: string,
): Promise<boolean> {
  // STEP 1: Validate the lookup and fetch its newest code.
  if (
    !identifier.trim() ||
    !type.trim() ||
    (code !== undefined && !/^\d{6}$/.test(code)) ||
    !Number.isSafeInteger(deviceId) ||
    deviceId < 1 ||
    deviceId > 2147483647
  )
    return false;
  const key =
    type === "signup" ? identifier.trim().toLowerCase() : identifier.trim();
  const [found] =
    await getDb()`SELECT id, hash_code, used, expire_after AT TIME ZONE 'UTC' AS expires_at
    FROM sent_codes WHERE identifier = ${key} AND device_id = ${deviceId} AND type = ${type}
    ORDER BY COALESCE(updated_at, created_at) DESC, id DESC LIMIT 1`;
  if (!found) return false;
  const row = found as {
    id: string;
    hash_code: string;
    used: boolean;
    expires_at: Date | string;
  };
  if (row.used) return false;

  // STEP 2: Verify the code only when the caller supplied one.
  if (code !== undefined) {
    if (!/^[0-9a-f]{64}$/i.test(row.hash_code)) return false;
    const expected = Buffer.from(row.hash_code, "hex");
    const actual = Buffer.from(codeHash(row.id, key, code, type), "hex");
    if (!timingSafeEqual(actual, expected)) return false;
  }

  // STEP 3: Check expiry after loading the stored date.
  return Date.now() < new Date(row.expires_at).getTime();
}

/**
 * Redeems a signup code and creates the user in one database statement.
 * 1. Limit guesses for the code ID.
 * 2. Claim the latest valid code and insert all account records atomically.
 */
export async function completeSignup(
  id: string,
  email: string,
  code: string,
  deviceId: number,
) {
  // STEP 1: Limit attempts before checking the six-digit code.
  const redis = await getRedis();
  const attemptsKey = `signup:attempts:${id}`;
  const attempts = await redis.incr(attemptsKey);
  await redis.expire(attemptsKey, 300);
  if (attempts > 5) return null;

  // STEP 2: Mark the code used and create all related rows together.
  const userId = randomUUID(),
    emailId = randomUUID();
  const [user] = await getDb()`
    WITH claimed AS (
      UPDATE sent_codes SET used = true, updated_at = now() AT TIME ZONE 'UTC'
      WHERE id = ${id} AND identifier = ${email} AND device_id = ${deviceId} AND type = 'signup'
        AND used = false AND expire_after > now() AT TIME ZONE 'UTC' AND hash_code = ${codeHash(id, email, code)}
        AND id = (SELECT id FROM sent_codes WHERE identifier = ${email} AND device_id = ${deviceId}
                  AND type = 'signup' ORDER BY COALESCE(updated_at, created_at) DESC, id DESC LIMIT 1)
      RETURNING identifier, payload
    ), new_user AS (
      INSERT INTO users (id, first_name, last_name)
      SELECT ${userId}, payload->>'first_name', payload->>'last_name' FROM claimed
      RETURNING id, first_name, last_name, created_at
    ), new_email AS (
      INSERT INTO user_emails (id, user_id, email)
      SELECT ${emailId}, new_user.id, claimed.identifier FROM new_user CROSS JOIN claimed
      RETURNING user_id, email
    ), new_password AS (
      INSERT INTO user_passwords (user_id, password_hash)
      SELECT new_user.id, claimed.payload->>'password_hash' FROM new_user CROSS JOIN claimed
      RETURNING user_id
    )
    SELECT u.id, u.first_name, u.last_name, e.email, u.created_at FROM new_user u
    JOIN new_email e ON e.user_id = u.id JOIN new_password p ON p.user_id = u.id`;
  return user ?? null;
}
