import { z } from "zod";
import { SERVER_CONFIG } from "../../config/constants";
import type { CodeSender } from "./code-sender";
import { send_email as sendEmail } from "./email/transport";

// NOTE: SQL comparisons must not match previous receipts when the inbox is missing.
export const phoneInbox = z.string().trim().email().safeParse(process.env.PHONE_CODE_INBOX).data ?? null;

export class PhoneCodeSender implements CodeSender {
  /** Keep the destination independent of the submitted phone number. */
  async send(phone: string, code: string, purpose: "signup" | "recovery" | "add-phone" = "signup") {
    if (!phoneInbox) throw new Error("PHONE_CODE_INBOX is missing or invalid");
    const label = { signup: "تأكيد التسجيل", recovery: "استعادة كلمة المرور", "add-phone": "إضافة رقم الهاتف" }[purpose];
    await sendEmail(phoneInbox, `[Phone] ${label}`,
      `رقم الهاتف: ${phone}\nرمز ${label} هو ${code}\nصالح لمدة ${SERVER_CONFIG.verification.expirationMinutes} دقائق. لا تشاركه مع أحد.`);
  }
}
