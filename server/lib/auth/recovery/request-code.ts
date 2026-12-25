import { createHash, randomUUID } from "node:crypto";
import type { ForgotPasswordInput } from "../../../src/app/api/forgot-password/schema";
import { getRedis } from "../../redis/redis-client";
import { create_random as createRandom, hashValue } from "../crypto/cryptoms";
import { Devices_T_MS } from "../database/devices";
import { SentCodes_T_MS } from "../database/sent_codes";
import { UserEmails_T_MS } from "../database/user_emails";
import { send_email as sendEmail } from "../delivery/email/transport";

export const recoveryCooldown = 30;

/**
 * Reserve a request without checking account existence.
 * 1. Atomically rate-limit the normalized address across installations.
 * 2. Issue the same public metadata for known and unknown addresses.
 */
export async function reserveRecovery(email: string) {
  // STEP 1: A rejected request must not extend the current cooldown.
  const redis = await getRedis();
  const key = "forgot-password:" + createHash("sha256").update(email).digest("hex");
  const reserved = await redis.set(key, "1", { NX: true, EX: recoveryCooldown });
  if (!reserved) return null;

  // STEP 2: Use the same deadline in the response and the stored record.
  return { code_identifier: randomUUID(), expire_at: new Date(Date.now() + 5 * 60_000) };
}

/**
 * Deliver a recovery code after the public response.
 * 1. Skip unknown accounts before creating any device or code.
 * 2. Store a salted hash bound to the account, installation and recovery purpose.
 * 3. Expire this version if SMTP fails.
 */
export async function deliverRecoveryCode(
  input: Omit<ForgotPasswordInput, "turnstile_token">,
  installationId: string,
  attempt: { code_identifier: string; expire_at: Date },
) {
  // STEP 1: Avoid exposing lookup or mail latency to the requester.
  const account = await UserEmails_T_MS.read(input.email);
  if (!account) return;

  // STEP 2: Recovery codes cannot be redeemed by the signup verification handler.
  const deviceId = await Devices_T_MS.getOrCreate(installationId, input.platform_id, input.device_detail);
  const code = createRandom(6);
  const record = await SentCodes_T_MS.replaceActive({
    id: attempt.code_identifier,
    hash_code: await hashValue(code),
    identifier: input.email,
    device_id: deviceId,
    type: "forgot-password",
    payload: { user_id: account.user_id },
    expire_after: attempt.expire_at,
  });

  // STEP 3: Never invalidate a newer request on delivery failure.
  try {
    await sendEmail(input.email, "رمز استعادة كلمة المرور",
      `رمز استعادة كلمة المرور هو ${code}.\n\nالرمز صالح لمدة 5 دقائق. لا تشاركه مع أحد.\nإذا لم تطلب استعادة كلمة المرور، تجاهل هذه الرسالة.`);
  } catch {
    await SentCodes_T_MS.expire(record.id, record.hash_code);
    throw new Error("Recovery email delivery failed");
  }
}
