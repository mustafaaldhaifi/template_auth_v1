import type { CodeSender } from "./code-sender";
import { EmailCodeSender } from "./email-code-sender";
import { PhoneCodeSender } from "./phone-code-sender";

type DeliveryChannel = "email" | "phone";

// Register supported implementations here without coupling signup logic to SMTP.
const senders: Readonly<Partial<Record<DeliveryChannel, CodeSender>>> = {
  email: new EmailCodeSender(),
  phone: new PhoneCodeSender(),
};

export function getCodeSender(channel: DeliveryChannel): CodeSender | undefined {
  return senders[channel];
}
