import { SERVER_CONFIG } from "../../../config/constants";
import { z } from "zod";
import { deviceFields, forbiddenField, loginPassword, verificationFields } from "./common";

export const googleLoginSchema = z.object({
  provider: z.literal("google"),
  id_token: z.string().trim().min(1).max(SERVER_CONFIG.validation.googleTokenMaxLength),
  source: z.enum(["login", "register"]).default("login"),
  username: z.string().max(30).optional(),
  link_password: loginPassword.optional(),
  email: forbiddenField,
  identifier: forbiddenField,
  password: forbiddenField,
  ...deviceFields,
  ...verificationFields,
});
