import { SERVER_CONFIG } from "../../config/constants";
import { send_email as sendEmail } from "./email/transport";
import type { CodeSender } from "./code-sender";

export class EmailCodeSender implements CodeSender {
  /** Deliver the requested email template to the account address. */
  async send(email: string, code: string, purpose: "signup" | "recovery" = "signup"): Promise<void> {
    const { subject, text } = purpose === "signup" ? signupVerificationEmail(code) : {
      subject: "رمز استعادة كلمة المرور",
      text: `رمز استعادة كلمة المرور هو ${code}.\n\nالرمز صالح لمدة ${SERVER_CONFIG.verification.expirationMinutes} دقائق. لا تشاركه مع أحد.\nإذا لم تطلب استعادة كلمة المرور، تجاهل هذه الرسالة.`,
    };
    await sendEmail(email, subject, text);
  }
}

/** Builds the email subject and message for signup verification. */
export function signupVerificationEmail(code: string) {
  return {
    subject: "تأكيد إنشاء حسابك | رمز التحقق",
    text: `مرحبًا،

شكرًا لبدء إنشاء حسابك. لإتمام التسجيل، أدخل رمز التحقق التالي:

${code}

هذا الرمز صالح لمدة ${SERVER_CONFIG.verification.expirationMinutes} دقائق. حفاظًا على أمان حسابك، لا تشاركه مع أي شخص.

إذا لم تطلب إنشاء حساب، يمكنك تجاهل هذه الرسالة.`,
  };
}
