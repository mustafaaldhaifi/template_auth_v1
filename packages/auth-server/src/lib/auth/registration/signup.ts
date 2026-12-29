import { createRegistration } from "@mustafaaldhaifi/auth-core";
import { SERVER_CONFIG } from "../../config/constants";
import { Devices_T_MS } from "../database/devices";
import { SentCodes_T_MS } from "../database/sent_codes";
import { UserEmails_T_MS } from "../database/user_emails";
import { UserPhones_T_MS } from "../database/user_phones";
import { Users_T_MS } from "../database/users";
import { phoneInbox } from "../delivery/phone-code-sender";
import { getCodeSender } from "../delivery/senders";

export type { RegistrationResult } from "@mustafaaldhaifi/auth-core";

export const { processRegistration, resendSignupCode, verifySignupCode, saveSentCode } = createRegistration({
  devices: Devices_T_MS,
  codes: SentCodes_T_MS,
  phoneInbox,
  getCodeSender,
  expirationMinutes: SERVER_CONFIG.verification.expirationMinutes,
  isPhoneRegistered: async phone => !!await UserPhones_T_MS.read(phone),
  isEmailReserved: email => UserEmails_T_MS.isReserved(email),
  isUsernameTaken: Users_T_MS.isUsernameTaken,
  completeSignup: (record, payload) => Users_T_MS.completeSignup(record, payload),
});
