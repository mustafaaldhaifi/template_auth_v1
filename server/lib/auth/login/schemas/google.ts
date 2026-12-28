import { z } from "zod";
import { deviceFields, forbiddenField, loginPassword, verificationFields } from "./common";

export const googleLoginSchema = z.object({
  provider: z.literal("google"),
  id_token: z.string().trim().min(1).max(8192),
  source: z.enum(["login", "register"]).default("login"),
  link_password: loginPassword.optional(),
  email: forbiddenField,
  identifier: forbiddenField,
  password: forbiddenField,
  ...deviceFields,
  ...verificationFields,
});
