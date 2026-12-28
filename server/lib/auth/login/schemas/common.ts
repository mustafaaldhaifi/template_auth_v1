import { SERVER_CONFIG } from "../../../config/constants";
import { z } from "zod";
import { turnstileToken } from "../../security/turnstile";
import { deviceDetailSchema, platformSchema } from "../../validate/request";
import { restorationFields } from "./restoration";

export const loginPassword = z.string().min(1).max(SERVER_CONFIG.validation.passwordMaxLength);

// NOTE: Reject fields belonging to the other provider instead of silently stripping them.
export const forbiddenField = z.never().optional();

export const verificationFields = {
  ...restorationFields,
  turnstile_token: turnstileToken,
};

export const deviceFields = {
  platform_id: platformSchema,
  device_detail: deviceDetailSchema.optional(),
};
