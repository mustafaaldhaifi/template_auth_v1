import { createHmac, randomUUID } from "node:crypto";
import { SentCodes_T_MS } from "./database/sent_codes";

const secret = () => {
  if (!process.env.PASSWORD_RESET_CODE_SECRET)
    throw new Error("PASSWORD_RESET_CODE_SECRET is not configured.");
  return process.env.PASSWORD_RESET_CODE_SECRET;
};
const codeHash = (code: string) => createHmac("sha256", secret()).update(code).digest("hex");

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
 * 2. Replace active codes with the keyed hash and signup payload.
 */
export async function saveSentCode(
  identifier: string,
  deviceId: number,
  type: string,
  code: string,
  payload?: Record<string, unknown>,
): Promise<{ id: string; expire_after: Date }> {
  // STEP 1: Keep each issuance independently addressable.
  const id = randomUUID();

  // STEP 2: Store only the hash, never the plain code.
  return SentCodes_T_MS.replaceActive({
    id,
    hash_code: codeHash(code),
    identifier: identifier,
    device_id: deviceId,
    type,
    payload,
    expire_after: new Date(Date.now() + 5 * 60 * 1000),
  });
}

/** Replaces a sent code's hash and expiry using its ID. */
export async function renewSentCode(id: string, code: string): Promise<boolean> {
  return SentCodes_T_MS.update(id, codeHash(code));
}
