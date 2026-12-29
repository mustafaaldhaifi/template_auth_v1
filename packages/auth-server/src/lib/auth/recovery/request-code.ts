import { createRecovery } from "@mustafaaldhaifi/auth-core";
import { SERVER_CONFIG } from "../../config/constants";
import { getRedis } from "../../redis/redis-client";
import { Devices_T_MS } from "../database/devices";
import { SentCodes_T_MS } from "../database/sent_codes";
import { UserEmails_T_MS } from "../database/user_emails";
import { UserPhones_T_MS } from "../database/user_phones";
import { Users_T_MS } from "../database/users";
import { getCodeSender } from "../delivery/senders";

export const recoveryCooldown = SERVER_CONFIG.verification.recoveryCooldownSeconds;
export const { reserveRecovery, deliverRecoveryCode, resetPassword } = createRecovery({
  devices: Devices_T_MS,
  codes: SentCodes_T_MS,
  getCodeSender,
  recoveryCooldown,
  expirationMinutes: SERVER_CONFIG.verification.expirationMinutes,
  reserve: async (key, seconds) => !!await (await getRedis()).set(key, "1", { NX: true, EX: seconds }),
  readAccount: ({ type, value }) => type === "phone" ? UserPhones_T_MS.readForRecovery(value) : UserEmails_T_MS.readForRecovery(value),
  readRecovery: (id, identifier, installationId, platform) => Users_T_MS.readRecovery(id, identifier, installationId, platform),
  completeRecovery: (attempt, passwordHash) => Users_T_MS.completeRecovery(attempt, passwordHash),
});
