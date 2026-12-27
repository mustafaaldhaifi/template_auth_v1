import { z } from "zod";
import { turnstileToken } from "../../../../lib/auth/security/turnstile";
import { deviceDetailSchema, contactFields, resolveContact, platformSchema } from "../../../../lib/auth/validate/request";

export const loginSchema = z.object({
  turnstile_token: turnstileToken,
  platform_id: platformSchema,
  ...contactFields,
  password: z.string().min(1).max(128),
  device_detail: deviceDetailSchema.optional(),
}).transform(resolveContact);

export type LoginInput = z.infer<typeof loginSchema>;
