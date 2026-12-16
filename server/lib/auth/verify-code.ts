import { z } from "zod";
import { SCRYPT_HASH_PATTERN, verifyValue } from "../crypto/cryptoms";
import { UUID_PATTERN } from "../validate/request";
import { Devices_T_MS } from "./database/devices";
import { SentCodes_T_MS } from "./database/sent_codes";
import { Users_T_MS } from "./database/users";
import { registerSchema, SIGNUP_CODE_TYPE } from "./signup";

export const verifyCodeSchema = registerSchema.pick({ identifier: true, platform_id: true }).extend({
  code_identifier: z.string().regex(UUID_PATTERN),
  code: z.string().regex(/^[0-9]{6}$/),
});

const signupPayloadSchema = registerSchema.pick({ first_name: true, last_name: true }).extend({
  password_hash: z.string().regex(SCRYPT_HASH_PATTERN),
});

/**
 * Verifies an email signup without starting a session.
 * 1. Require a registered installation and an email identifier.
 * 2. Check the bound signup code and reject inactive or incorrect codes.
 * 3. Validate the saved credentials and complete the signup atomically.
 */
export async function verifySignupCode(values: z.infer<typeof verifyCodeSchema>, installationId: string) {
  // STEP 1: Verification must never create a device.
  const deviceId = await Devices_T_MS.read(installationId);
  if (deviceId === null) return "DEVICE_REQUIRED";
  if (values.identifier.type !== "email") return "INVALID_CODE";

  // STEP 2: Reject inactive codes before running scrypt.
  const record = await SentCodes_T_MS.read({
    id: values.code_identifier,
    identifier: values.identifier.value,
    device_id: deviceId,
    type: SIGNUP_CODE_TYPE,
  });
  if (!record || record.used || record.expire_after.getTime() <= Date.now() ||
      !SCRYPT_HASH_PATTERN.test(record.hash_code) || !(await verifyValue(values.code, record.hash_code))) {
    return "INVALID_CODE";
  }

  // STEP 3: Only the stored signup can supply names and the existing password hash.
  const payload = signupPayloadSchema.safeParse(record.payload);
  if (!payload.success) throw new Error("Invalid stored signup payload");
  return Users_T_MS.completeSignup(record, payload.data);
}
