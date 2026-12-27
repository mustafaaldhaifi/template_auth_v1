import { z } from "zod";
import { contactFields, resolveContact, nonBlank, platformSchema, uuidSchema } from "../../../../lib/auth/validate/request";

export const resetPasswordSchema = z.object({
  platform_id: platformSchema,
  ...contactFields,
  code_identifier: uuidSchema.transform(id => id.toLowerCase()),
  code: z.string().regex(/^[0-9]{6}$/),
  new_password: nonBlank(128).min(8),
}).transform(resolveContact);

export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
