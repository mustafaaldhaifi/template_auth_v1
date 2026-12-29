import type { CodeResponse, SuccessResponse } from "@mustafaaldhaifi/auth-types";
import { SERVER_CONFIG } from "../config/constants";
import { create_random as createRandom, verifyValue } from "./crypto/cryptoms";
import { getDb } from "../db/neon/db";
import { getRedis } from "../redis/redis-client";
import { Devices_T_MS } from "./database/devices";
import { SentCodes_T_MS } from "./database/sent_codes";
import { PhoneCodeSender } from "./delivery/phone-code-sender";
import { ERRORS } from "./errors/codes";
import { errorResponse } from "./errors/requests";
import { saveSentCode } from "./registration/signup";

type Owner = { userId: string; sessionId: string };
const purpose = "add-phone";

/**
 * Issue a phone addition challenge for an authenticated device.
 * 1. Reject existing phones and unknown devices.
 * 2. Reserve a cooldown and store the code only while the account remains active.
 * 3. Deliver the code or expire only the failed challenge.
 */
export async function requestPhone(owner: Owner, installationId: string, phone: string) {
  // STEP 1: Adding a phone cannot replace an existing number.
  const sql = getDb();
  const [taken] = await sql`SELECT 1 FROM user_phones WHERE user_id = ${owner.userId} OR phone = ${phone} LIMIT 1`;
  if (taken) return errorResponse(ERRORS.USER_PHONE_REGISTERED);
  const deviceId = await Devices_T_MS.read(installationId);
  if (deviceId === null) return errorResponse(ERRORS.DEVICE_NOT_REGISTERED);

  // STEP 2: Changing the input must not bypass the account cooldown.
  const redis = await getRedis();
  if (!await redis.set("add-phone:" + owner.userId, "1", { NX: true, EX: SERVER_CONFIG.verification.phoneCooldownSeconds })) {
    return errorResponse(ERRORS.RECOVERY_COOLDOWN);
  }
  const code = createRandom();
  const saved = await saveSentCode(phone, deviceId, purpose, code, {
    user_id: owner.userId, session_id: owner.sessionId,
  });

  if (!saved) return errorResponse(ERRORS.AUTH_SESSION_INVALID);

  // STEP 3: The delivery address is configured exclusively on the server.
  try {
    await new PhoneCodeSender().send(phone, code, purpose);
    return Response.json({ code_identifier: saved.id, expire_at: saved.expire_after } satisfies CodeResponse<Date>,
      { headers: { "Cache-Control": "no-store" } });
  } catch {
    await SentCodes_T_MS.expire(saved.id, saved.hash_code);
    return errorResponse(ERRORS.VERIFICATION_DELIVERY_FAILED);
  }
}

/**
 * Commit a phone addition without granting password recovery through the shared inbox.
 * 1. Bind the challenge to the account, session, installation, phone and purpose.
 * 2. Limit guesses and verify the submitted code.
 * 3. Serialize additions, consume the current challenge and insert the phone atomically.
 */
export async function verifyPhone(owner: Owner, installationId: string, phone: string, id: string, code: string) {
  // STEP 1: Reject stale or unrelated challenges before hashing.
  const device = await Devices_T_MS.read(installationId);
  const invalid = () => errorResponse(ERRORS.VERIFICATION_CODE_INVALID);
  if (device === null) return invalid();
  const saved = await SentCodes_T_MS.read({ id, identifier: phone, type: purpose, device_id: device });
  if (!saved || saved.used || saved.expire_after.getTime() <= Date.now() ||
      saved.payload?.user_id !== owner.userId || saved.payload.session_id !== owner.sessionId) return invalid();

  // STEP 2: Count parallel guesses before checking the hash.
  const redis = await getRedis();
  const [tries] = await redis.multi()
    .incr("phone-attempt:" + id)
    .expire("phone-attempt:" + id, SERVER_CONFIG.verification.phoneAttemptWindowSeconds)
    .exec();
  if (Number(tries) > SERVER_CONFIG.verification.phoneMaxAttempts || !await verifyValue(code, saved.hash_code)) return invalid();

  // STEP 3: The user lock prevents simultaneous claims for different numbers.
  const sql = getDb();
  try {
    const [, rows] = await sql.transaction([
      sql`SELECT id FROM users WHERE id = ${owner.userId} FOR UPDATE`,
      sql`WITH claimed AS (
        UPDATE sent_codes c SET used = true, payload = NULL, updated_at = clock_timestamp() AT TIME ZONE 'UTC'
        FROM auth_sessions s
        WHERE c.id = ${id} AND c.identifier = ${phone} AND c.type = ${purpose} AND c.device_id = ${device}
          AND NOT c.used AND c.hash_code = ${saved.hash_code} AND c.expire_after > clock_timestamp() AT TIME ZONE 'UTC'
          AND c.payload->>'user_id' = ${owner.userId} AND c.payload->>'session_id' = ${owner.sessionId}
          AND s.id = ${owner.sessionId} AND s.user_id = ${owner.userId} AND s.device_id = c.device_id
          AND s.revoked_at IS NULL AND s.expires_at > now()
          AND NOT EXISTS (SELECT 1 FROM user_phones WHERE user_id = ${owner.userId})
        RETURNING c.id, c.identifier
      )
      INSERT INTO user_phones (id, user_id, phone, verified_at)
      SELECT id, ${owner.userId}, identifier, clock_timestamp() AT TIME ZONE 'UTC' FROM claimed
      RETURNING id`,
    ]);
    return rows.length === 1 ? Response.json({ success: true } satisfies SuccessResponse) : invalid();
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "23505") {
      return errorResponse(ERRORS.USER_PHONE_REGISTERED);
    }
    throw error;
  }
}
