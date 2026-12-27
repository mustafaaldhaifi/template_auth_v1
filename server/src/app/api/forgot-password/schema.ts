import { z } from "zod";
import { turnstileToken } from "../../../../lib/auth/security/turnstile";
import { deviceDetailSchema, contactFields, resolveContact, platformSchema } from "../../../../lib/auth/validate/request";

export const forgotPasswordSchema = z.object({
  ...contactFields,
  platform_id: platformSchema,
  device_detail: deviceDetailSchema.optional(),
  turnstile_token: turnstileToken,
}).transform(resolveContact);

export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
