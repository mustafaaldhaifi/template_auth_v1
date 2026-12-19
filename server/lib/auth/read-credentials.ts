import { z } from "zod";
import { emailSchema, platformSchema } from "../validate/request";
import { registerSchema } from "./signup";

const email = z.string().trim().pipe(emailSchema);

export const loginSchema = z.object({
  platform_id: platformSchema,
  email: email.optional(),
  identifier: email.optional(),
  password: z.string().min(1).max(128),
  device_detail: registerSchema.shape.device_detail.optional(),
}).refine(
  values => Boolean(values.email || values.identifier) &&
    (!values.email || !values.identifier || values.email === values.identifier),
  { message: "Provide one email address", path: ["identifier"] },
);
