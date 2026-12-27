import { phoneInbox } from "../delivery/phone-code-sender";
import type { ResendCodeInput } from "../../../src/app/api/resend-code/schema";
import { create_random as createRandom, SCRYPT_HASH_PATTERN, verifyValue } from "../crypto/cryptoms";
import { Devices_T_MS } from "../database/devices";
import { SentCodes_T_MS } from "../database/sent_codes";
import { getCodeSender } from "../delivery/senders";
import {
  isIdentifierRegistered,
  deliverSignupCode,
  renewSentCode,
  SIGNUP_CODE_TYPE,
  signupPayloadSchema,
} from "./signup";

/**
 * Resends a code for the latest signup, including an expired code.
 * 1. Require a known device and a supported delivery channel.
 * 2. Reject stale, used, incomplete, or already registered attempts.
 * 3. Rotate the code and send only if the database accepted this renewal.
 */
export async function resendSignupCode(values: ResendCodeInput, installationId: string) {
  // STEP 1: Resending must never create a new installation.
  const deviceId = await Devices_T_MS.read(installationId);
  if (deviceId === null) return { success: false, error: "DEVICE_REQUIRED" } as const;
  const sender = getCodeSender(values.identifier.type);
  if (!sender) return { success: false, error: "PHONE_UNAVAILABLE" } as const;

  // STEP 2: The stored payload remains the sole source of pending signup details.
  const identifier = values.identifier.value;
  const record = await SentCodes_T_MS.readLatest(identifier, deviceId, SIGNUP_CODE_TYPE);
  if (!record || record.id !== values.code_identifier || record.used ||
      (values.identifier.type === "phone" && record.payload?.phone_inbox !== phoneInbox) ||
      !signupPayloadSchema.safeParse(record.payload).success) {
    return { success: false, error: "INVALID_ATTEMPT" } as const;
  }
  if (await isIdentifierRegistered(values.identifier)) {
    return { success: false, error: values.identifier.type === "phone" ? "PHONE_REGISTERED" : "EMAIL_REGISTERED" } as const;
  }

  // STEP 3: Avoid accidentally reissuing the same six digits under a different salt.
  let code = createRandom(6);
  while (SCRYPT_HASH_PATTERN.test(record.hash_code) && await verifyValue(code, record.hash_code)) {
    code = createRandom(6);
  }
  const renewed = await renewSentCode(record, code);
  if (!renewed) return { success: false, error: "INVALID_ATTEMPT" } as const;
  return deliverSignupCode(sender, identifier, code, renewed);
}
