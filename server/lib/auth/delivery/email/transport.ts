import { SERVER_CONFIG } from "../../../config/constants";
import nodemailer from "nodemailer";

/**
 * Delivers a verification email.
 * 1. Reject missing SMTP settings at delivery time.
 * 2. Send through a TLS-protected connection.
 */
export async function send_email(email: string, subject: string, text: string) {
  // STEP 1: Let the caller handle configuration failures like other delivery failures.
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM } = process.env;
  if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASS || !SMTP_FROM)
    throw new Error("SMTP is not configured.");

  // STEP 2: Require STARTTLS when the connection does not use implicit TLS.
  const implicitTls = Number(SMTP_PORT) === SERVER_CONFIG.delivery.implicitTlsPort;
  await nodemailer
    .createTransport({
      host: SMTP_HOST,
      port: Number(SMTP_PORT),
      secure: implicitTls,
      requireTLS: !implicitTls,
      auth: { user: SMTP_USER, pass: SMTP_PASS },
    })
    .sendMail({
      from: SMTP_FROM,
      to: email,
      subject: subject,
      text: text,
    });
}
