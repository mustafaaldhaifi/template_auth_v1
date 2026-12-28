import { phoneInbox } from "../delivery/phone-code-sender";
import type { VerifyCodeInput } from "../../../src/app/api/verify-code/schema";
import { SCRYPT_HASH_PATTERN, verifyValue } from "../crypto/cryptoms";
import { Devices_T_MS } from "../database/devices";
import { SentCodes_T_MS } from "../database/sent_codes";
import { Users_T_MS } from "../database/users";
import { signupPayloadSchema, SIGNUP_CODE_TYPE } from "./signup";

/**
 * Verifies a signup without starting a session.
 * 1. Require a registered installation for either channel.
 * 2. Check the bound signup code and reject inactive or incorrect codes.
 * 3. Validate the saved credentials and complete the signup atomically.
 */
export async function verifySignupCode(values: VerifyCodeInput, installationId: string) {
  // STEP 1: Verification must never create a device.
  const deviceId = await Devices_T_MS.read(installationId);
  if (deviceId === null) return "DEVICE_REQUIRED";

  // STEP 2: Reject inactive codes and missing or mismatched phone inboxes before running scrypt.
  const record = await SentCodes_T_MS.read({
    id: values.code_identifier,
    identifier: values.identifier.value,
    device_id: deviceId,
    type: SIGNUP_CODE_TYPE,
  });
  if (!record || record.used || record.expire_after.getTime() <= Date.now() ||
      (values.identifier.type === "phone" && (!phoneInbox || record.payload?.phone_inbox !== phoneInbox)) ||
      !SCRYPT_HASH_PATTERN.test(record.hash_code) || !(await verifyValue(values.code, record.hash_code))) {
    return "INVALID_CODE";
  }

  // STEP 3: Only the stored signup can supply names and the existing password hash.
  const payload = signupPayloadSchema.safeParse(record.payload);
  if (!payload.success) throw new Error("Invalid stored signup payload");
  return Users_T_MS.completeSignup(record, payload.data);
}
