import { send_email as sendEmail } from "./email/transport";
import type { CodeSender } from "./code-sender";

export class EmailCodeSender implements CodeSender {
  /** Send the signup template through the existing SMTP transport. */
  async send(email: string, code: string): Promise<void> {
    const { subject, text } = signupVerificationEmail(code);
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

هذا الرمز صالح لمدة 5 دقائق. حفاظًا على أمان حسابك، لا تشاركه مع أي شخص.

إذا لم تطلب إنشاء حساب، يمكنك تجاهل هذه الرسالة.`,
  };
}
