import nodemailer from "nodemailer";

const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM } = process.env;
if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASS || !SMTP_FROM)
  throw new Error("SMTP is not configured.");

export async function send_email(email: string, subject: string, text: string) {
  await nodemailer
    .createTransport({
      host: SMTP_HOST,
      port: Number(SMTP_PORT),
      secure: Number(SMTP_PORT) === 465,
      requireTLS: Number(SMTP_PORT) !== 465,
      auth: { user: SMTP_USER, pass: SMTP_PASS },
    })
    .sendMail({
      from: SMTP_FROM,
      to: email,
      subject: subject,
      text: text,
    });
}
