import { SERVER_CONFIG } from "../../lib/config/constants";
import { z } from "zod";
import { turnstileToken } from "../../lib/auth/security/turnstile";
import {
  deviceDetailSchema,
  identifierSchema,
  nonBlank,
  platformSchema,
  signupNameSchema,
  uuidSchema,
} from "../../lib/auth/validate/request";

export const registerSchema = z.object({
  turnstile_token: turnstileToken,
  code_identifier: uuidSchema.optional(),
  platform_id: platformSchema,
  username: z.string().optional(),
  first_name: signupNameSchema,
  last_name: signupNameSchema,
  password: nonBlank(SERVER_CONFIG.validation.passwordMaxLength).min(SERVER_CONFIG.validation.newPasswordMinLength),
  device_detail: deviceDetailSchema,
  identifier: identifierSchema.optional(),
});

export type RegisterInput = z.infer<typeof registerSchema>;
