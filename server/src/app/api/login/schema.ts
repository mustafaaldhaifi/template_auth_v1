import { z } from "zod";
import { deviceDetailSchema, emailSchema, platformSchema } from "../../../../lib/auth/validate/request";

const email = z.string().trim().pipe(emailSchema);

export const loginSchema = z.object({
  platform_id: platformSchema,
  email: email.optional(),
  identifier: email.optional(),
  password: z.string().min(1).max(128),
  device_detail: deviceDetailSchema.optional(),
}).refine(
  values => Boolean(values.email || values.identifier) &&
    (!values.email || !values.identifier || values.email === values.identifier),
  { message: "Provide one email address", path: ["identifier"] },
);

export type LoginInput = z.infer<typeof loginSchema>;
