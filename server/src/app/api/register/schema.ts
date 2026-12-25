import { z } from "zod";
import { turnstileToken } from "../../../../lib/auth/security/turnstile";
import {
  deviceDetailSchema,
  identifierSchema,
  nonBlank,
  platformSchema,
  signupNameSchema,
  uuidSchema,
} from "../../../../lib/auth/validate/request";

export const registerSchema = z.object({
  turnstile_token: turnstileToken,
  code_identifier: uuidSchema.optional(),
  platform_id: platformSchema,
  first_name: signupNameSchema,
  last_name: signupNameSchema,
  password: nonBlank(128).min(8),
  device_detail: deviceDetailSchema,
  identifier: identifierSchema,
});

export type RegisterInput = z.infer<typeof registerSchema>;
