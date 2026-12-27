import type { CodeSender } from "./code-sender";
import { send_email as sendEmail } from "./email/transport";

// This server-only destination is temporary until the SMS provider is configured.
export const phoneInbox = "mustafaaldhaifi@gmail.com";

export class PhoneCodeSender implements CodeSender {
  /** Keep the destination independent of the submitted phone number. */
  async send(phone: string, code: string, purpose: "signup" | "recovery" = "signup") {
    const label = purpose === "signup" ? "تأكيد التسجيل" : "استعادة كلمة المرور";
    await sendEmail(phoneInbox, `[Phone] ${label}`,
      `رقم الهاتف: ${phone}\nرمز ${label} هو ${code}\nصالح لمدة 5 دقائق. لا تشاركه مع أحد.`);
  }
}
