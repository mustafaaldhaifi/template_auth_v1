import { randomUUID } from "node:crypto";
import { z } from "zod";
import { create_random as createRandom, hashValue, SCRYPT_HASH_PATTERN, verifyValue } from "../crypto/cryptoms";
import { nonBlank, UUID_PATTERN } from "../validate/request";
import { Devices_T_MS } from "./database/devices";
import { SentCodes_T_MS, type SentCodeRow } from "./database/sent_codes";
import { UserEmails_T_MS } from "./database/user_emails";
import { UserPhones_T_MS } from "./database/user_phones";
import { send_email as sendEmail } from "./email/emai_ms";

export const SIGNUP_CODE_TYPE = "signup";
const identifierSchema = z
  .string()
  .trim()
  .pipe(
    z.union([
      z
        .email()
        .max(254)
        .transform((value) => ({ type: "email" as const, value: value.toLowerCase() })),
      z
        .string()
        .regex(/^\+[1-9]\d{1,14}$/)
        .transform((value) => ({ type: "phone" as const, value })),
    ]),
  );

export const registerSchema = z.object({
  code_identifier: z.string().regex(UUID_PATTERN).optional(),
  platform_id: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  first_name: nonBlank(80),
  last_name: nonBlank(80),
  password: nonBlank(128).min(8),
  device_detail: z.object({ name: nonBlank(100), os_version: nonBlank(50) }),
  identifier: identifierSchema,
});

export const signupAttemptSchema = registerSchema.pick({ identifier: true, platform_id: true }).extend({
  code_identifier: z.string().regex(UUID_PATTERN).transform(id => id.toLowerCase()),
});

export const signupPayloadSchema = registerSchema.pick({ first_name: true, last_name: true }).extend({
  password_hash: z.string().regex(SCRYPT_HASH_PATTERN),
});

type RegisterValues = z.infer<typeof registerSchema>;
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

async function isIdentifierRegistered({ type, value }: RegisterValues["identifier"]) {
  const repository = type === "email" ? UserEmails_T_MS : UserPhones_T_MS;
  return (await repository.read(value)) !== null;
}

async function matchesSignupPayload(payload: SentCodeRow["payload"], values: RegisterValues) {
  if (payload?.first_name !== values.first_name || payload.last_name !== values.last_name)
    return false;
  return (
    typeof payload.password_hash === "string" && verifyValue(values.password, payload.password_hash)
  );
}

/**
 * Starts or resumes signup for a validated identifier and installation.
 * 1. Reject existing accounts before writing device records.
 * 2. Resolve the device and reject unrelated code IDs.
 * 3. Reuse the latest active code only for matching signup details.
 * 4. Replace the code atomically and expire it if delivery fails.
 */
export async function processRegistration(
  values: RegisterValues,
  installationId: string,
): Promise<RegistrationResult> {
  const { identifier, code_identifier: codeId } = values;
  const { type, value } = identifier;

  // STEP 1: Check the account before creating a device.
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
    latest.expire_after.getTime() > Date.now() &&
    (await matchesSignupPayload(latest.payload, values)) &&
    latest.expire_after.getTime() > Date.now()
  ) {
    return { success: true, code_identifier: latest.id, expire_at: latest.expire_after };
  }

  // STEP 4: Skip issuance for unsupported delivery channels.
  if (type === "phone") return { success: false, error: "PHONE_UNAVAILABLE" };
  const code = createRandom(6);
  const replacement = await saveSentCode(value, deviceId, SIGNUP_CODE_TYPE, code, {
    first_name: values.first_name,
    last_name: values.last_name,
    password_hash: await hashValue(values.password),
  });
  return deliverSignupCode(value, code, replacement);
}

/** Invalidate only the version whose email failed, even if a resend has already completed. */
export async function deliverSignupCode(
  value: string,
  code: string,
  replacement: { id: string; hash_code: string; expire_after: Date },
) {
  try {
    const { subject, text } = signupVerificationEmail(code);
    await sendEmail(value, subject, text);
  } catch {
    await SentCodes_T_MS.expire(replacement.id, replacement.hash_code);
    return { success: false, error: "DELIVERY_FAILED" } as const;
  }
  return { success: true, code_identifier: replacement.id, expire_at: replacement.expire_after } as const;
}

/** Builds the email subject and message for signup verification. */
export function signupVerificationEmail(code: string) {
  return {
    subject: "تأكيد إنشاء حسابك | رمز التحقق",
    text: `مرحبًا،

شكرًا لبدء إنشاء حسابك. لإتمام التسجيل، أدخل رمز التحقق التالي:

${code}

هذا الرمز صالح لمدة 5 دقائق. حفاظًا على أمان حسابك، لا تشاركه مع أي شخص.

إذا لم تطلب إنشاء حساب، يمكنك تجاهل هذه الرسالة.`,
  };
}

/**
 * Saves a sent code with a five-minute expiry and returns its ID and expiry.
 * 1. Allocate a fresh code ID.
 * 2. Replace active codes with the salted hash and signup payload.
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
    expire_after: new Date(Date.now() + 5 * 60 * 1000),
  });
}

/** Renew only the version read before hashing the replacement code. */
export async function renewSentCode(record: SentCodeRow, code: string) {
  return SentCodes_T_MS.renewSignup(record, await hashValue(code));
}
