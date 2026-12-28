import { SERVER_CONFIG } from "../../../../lib/config/constants";
import { z } from "zod";
import {
  contactFields, resolveContact, nonBlank, platformSchema, uuidSchema, verificationCodeSchema,
} from "../../../../lib/auth/validate/request";

export const resetPasswordSchema = z.object({
  platform_id: platformSchema,
  ...contactFields,
  code_identifier: uuidSchema.transform(id => id.toLowerCase()),
  code: verificationCodeSchema,
  new_password: nonBlank(SERVER_CONFIG.validation.passwordMaxLength).min(SERVER_CONFIG.validation.newPasswordMinLength),
}).transform(resolveContact);

export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
