import { SERVER_CONFIG } from "../../config/constants";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { create_random as createRandom, hashValue, SCRYPT_HASH_PATTERN, verifyValue } from "../crypto/cryptoms";
import type { RegisterInput } from "../../../src/app/api/register/schema";
import { signupNameSchema } from "../validate/request";
import { Devices_T_MS } from "../database/devices";
import { SentCodes_T_MS, type SentCodeRow } from "../database/sent_codes";
import { UserEmails_T_MS } from "../database/user_emails";
import { UserPhones_T_MS } from "../database/user_phones";
import type { CodeSender } from "../delivery/code-sender";
import { phoneInbox } from "../delivery/phone-code-sender";
import { getCodeSender } from "../delivery/senders";

export const SIGNUP_CODE_TYPE = "signup";

export const signupPayloadSchema = z.object({
  first_name: signupNameSchema,
  last_name: signupNameSchema,
  password_hash: z.string().regex(SCRYPT_HASH_PATTERN),
});

export type RegistrationResult =
  | { success: true; code_identifier: string; expire_at: Date }
  | {
      success: false;
      error:
        | "EMAIL_REGISTERED"
        | "PHONE_REGISTERED"
        | "CODE_NOT_FOUND"
        | "PHONE_UNAVAILABLE"
        | "DELIVERY_FAILED";
    };

export async function isIdentifierRegistered({ type, value }: RegisterInput["identifier"]) {
  if (type === "phone") return !!await UserPhones_T_MS.read(value);
  return UserEmails_T_MS.isReserved(value);
}

async function matchesSignupPayload(payload: SentCodeRow["payload"], values: RegisterInput) {
  if (payload?.first_name !== values.first_name || payload.last_name !== values.last_name)
    return false;
  return (
    typeof payload.password_hash === "string" && verifyValue(values.password, payload.password_hash)
  );
}

/**
 * Starts or resumes signup for a validated identifier and installation.
 * 1. Reject unavailable phone delivery and existing accounts before writing device records.
 * 2. Resolve the device and reject unrelated code IDs.
 * 3. Reuse the latest active code only for matching signup details.
 * 4. Send only a stored replacement and expire it if delivery fails.
 */
export async function processRegistration(
  values: RegisterInput,
  installationId: string,
): Promise<RegistrationResult> {
  const { identifier, code_identifier: codeId } = values;
  const { type, value } = identifier;

  // STEP 1: Check delivery and account availability before creating a device.
  if (type === "phone" && !phoneInbox) return { success: false, error: "PHONE_UNAVAILABLE" };
  if (await isIdentifierRegistered(identifier)) {
    return { success: false, error: type === "email" ? "EMAIL_REGISTERED" : "PHONE_REGISTERED" };
  }

  // STEP 2: An older ID may identify a retry, but only the latest code can be reused.
  const deviceId = await Devices_T_MS.getOrCreate(
    installationId,
    values.platform_id,
    values.device_detail,
  );
  const latest = await SentCodes_T_MS.readLatest(value, deviceId, SIGNUP_CODE_TYPE);
  if (codeId !== undefined && codeId !== latest?.id) {
    const requested = await SentCodes_T_MS.read({
      id: codeId,
      identifier: value,
      type: SIGNUP_CODE_TYPE,
      device_id: deviceId,
    });
    if (!requested) return { success: false, error: "CODE_NOT_FOUND" };
  }

  // STEP 3: Recheck expiry after the asynchronous password comparison.
  if (
    latest &&
    !latest.used &&
    (type === "email" || latest.payload?.phone_inbox === phoneInbox) &&
    latest.expire_after.getTime() > Date.now() &&
    (await matchesSignupPayload(latest.payload, values)) &&
    latest.expire_after.getTime() > Date.now()
  ) {
    return { success: true, code_identifier: latest.id, expire_at: latest.expire_after };
  }

  // STEP 4: Skip issuance for unsupported delivery channels.
  const sender = getCodeSender(type);
  if (!sender) return { success: false, error: "PHONE_UNAVAILABLE" };
  const code = createRandom();
  const replacement = await saveSentCode(value, deviceId, SIGNUP_CODE_TYPE, code, {
    first_name: values.first_name,
    last_name: values.last_name,
    password_hash: await hashValue(values.password),
    ...(type === "phone" && { phone_inbox: phoneInbox }),
  });
  if (!replacement) return { success: false, error: "DELIVERY_FAILED" };
  return deliverSignupCode(sender, value, code, replacement);
}

/**
 * Deliver through the selected channel and preserve failure cleanup.
 * 1. Send the code using the supplied implementation.
 * 2. Expire only the failed version, or return its public metadata on success.
 */
export async function deliverSignupCode(
  sender: CodeSender,
  value: string,
  code: string,
  replacement: { id: string; hash_code: string; expire_after: Date },
) {
  // STEP 1: The sender owns the channel, provider and message template.
  try {
    await sender.send(value, code);
  } catch {
    // STEP 2: An overlapping resend may already have replaced this hash.
    await SentCodes_T_MS.expire(replacement.id, replacement.hash_code);
    return { success: false, error: "DELIVERY_FAILED" } as const;
  }
  return { success: true, code_identifier: replacement.id, expire_at: replacement.expire_after } as const;
}

/**
 * Saves a sent code with the configured lifetime and returns its ID and expiry.
 * 1. Allocate a fresh code ID.
 * 2. Replace active codes or return null when issuance is no longer allowed.
 */
export async function saveSentCode(
  identifier: string,
  deviceId: number,
  type: string,
  code: string,
  payload?: Record<string, unknown>,
) {
  // STEP 1: Keep each issuance independently addressable.
  const id = randomUUID();

  // STEP 2: Store only the hash, never the plain code.
  return SentCodes_T_MS.replaceActive({
    id,
    hash_code: await hashValue(code),
    identifier,
    device_id: deviceId,
    type,
    payload,
    expire_after: new Date(Date.now() + SERVER_CONFIG.verification.expirationMinutes * 60_000),
  });
}

/** Renew only the version read before hashing the replacement code. */
export async function renewSentCode(record: SentCodeRow, code: string) {
  return SentCodes_T_MS.renewSignup(record, await hashValue(code));
}
