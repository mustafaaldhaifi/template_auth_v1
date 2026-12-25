import { z } from "zod";
import { turnstileToken } from "../../../../lib/auth/security/turnstile";
import { deviceDetailSchema, emailSchema, platformSchema } from "../../../../lib/auth/validate/request";

export const forgotPasswordSchema = z.object({
  email: z.string().trim().pipe(emailSchema),
  platform_id: platformSchema,
  device_detail: deviceDetailSchema.optional(),
  turnstile_token: turnstileToken,
});

export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
