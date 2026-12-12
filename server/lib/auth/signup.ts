import { createHmac, randomInt, randomUUID } from "node:crypto";
import nodemailer from "nodemailer";
import { hashValue } from "../crypto/cryptoms";
import { getDb } from "../db/neon/db";
import { getRedis } from "../redis/redis-client";

const secret = () => {
  if (!process.env.PASSWORD_RESET_CODE_SECRET) throw new Error("PASSWORD_RESET_CODE_SECRET is not configured.");
  return process.env.PASSWORD_RESET_CODE_SECRET;
};
const codeHash = (id: string, email: string, code: string) =>
  createHmac("sha256", secret()).update(`signup:${id}:${email}:${code}`).digest("hex");

/**
 * Resolves the stored device ID for a registration request.
 * 1. Validate the platform and installation ID.
 * 2. Find the matching device and ensure its ID fits sent_codes.device_id.
 */
export async function getSignupDeviceId(platform: unknown, installation: unknown) {
  // STEP 1: Require a recognized platform and installation ID.
  if ((platform !== 1 && platform !== 2 && platform !== 3) || typeof installation !== "string" || !installation) return null;
  // STEP 2: Resolve the device stored under the schema's installation column.
  const [device] = await getDb()`SELECT id FROM devices WHERE platform_id = ${platform} AND intallation_id = ${installation} LIMIT 1`;
  const id = Number(device?.id);
  return Number.isSafeInteger(id) && id > 0 && id <= 2147483647 ? id : null;
}

/**
 * Creates and emails a short-lived signup code without creating the user.
 * 1. Reject existing accounts and throttle new code requests.
 * 2. Save only hashes and pending user data, then send the code by SMTP.
 */
export async function startSignup(firstName: string, lastName: string, email: string, password: string, deviceId: number) {
  // STEP 1: Check account existence and limit resend frequency.
  const sql = getDb();
  if ((await sql`SELECT 1 FROM user_emails WHERE email = ${email} LIMIT 1`).length) return { status: "exists" } as const;
  const redis = await getRedis();
  const cooldown = `signup:send:${createHmac("sha256", secret()).update(email).digest("hex")}`;
  if (!await redis.set(cooldown, "1", { NX: true, EX: 60 })) return { status: "rate_limited" } as const;

  // STEP 2: Persist the pending signup and deliver its one-time code.
  const id = randomUUID();
  const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
  const payload = JSON.stringify({ first_name: firstName, last_name: lastName, password_hash: await hashValue(password) });
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM } = process.env;
  if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASS || !SMTP_FROM) throw new Error("SMTP is not configured.");
  await sql`INSERT INTO sent_codes (id, hash_code, expire_after, identifier, device_id, type, payload)
    VALUES (${id}, ${codeHash(id, email, code)}, (now() AT TIME ZONE 'UTC') + interval '5 minutes',
            ${email}, ${deviceId}, 'signup', ${payload}::json)`;
  try {
    await nodemailer.createTransport({ host: SMTP_HOST, port: Number(SMTP_PORT), secure: Number(SMTP_PORT) === 465,
      requireTLS: Number(SMTP_PORT) !== 465, auth: { user: SMTP_USER, pass: SMTP_PASS } })
      .sendMail({ from: SMTP_FROM, to: email, subject: "رمز تأكيد التسجيل", text: `رمز التحقق: ${code}\nصالح لمدة 5 دقائق.` });
  } catch {
    await sql`UPDATE sent_codes SET used = true WHERE id = ${id}`;
    return { status: "send_failed" } as const;
  }
  return { status: "sent", code_id: id } as const;
}

/**
 * Redeems a signup code and creates the user in one database statement.
 * 1. Limit guesses for the code ID.
 * 2. Claim the latest valid code and insert all account records atomically.
 */
export async function completeSignup(id: string, email: string, code: string, deviceId: number) {
  // STEP 1: Limit attempts before checking the six-digit code.
  const redis = await getRedis();
  const attemptsKey = `signup:attempts:${id}`;
  const attempts = await redis.incr(attemptsKey);
  await redis.expire(attemptsKey, 300);
  if (attempts > 5) return null;

  // STEP 2: Mark the code used and create all related rows together.
  const userId = randomUUID(), emailId = randomUUID();
  const [user] = await getDb()`
    WITH claimed AS (
      UPDATE sent_codes SET used = true, updated_at = now() AT TIME ZONE 'UTC'
      WHERE id = ${id} AND identifier = ${email} AND device_id = ${deviceId} AND type = 'signup'
        AND used = false AND expire_after > now() AT TIME ZONE 'UTC' AND hash_code = ${codeHash(id, email, code)}
        AND id = (SELECT id FROM sent_codes WHERE identifier = ${email} AND device_id = ${deviceId}
                  AND type = 'signup' ORDER BY created_at DESC, id DESC LIMIT 1)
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
