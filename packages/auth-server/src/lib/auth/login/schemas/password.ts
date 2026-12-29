import { z } from "zod";
import { normalizeUsername } from "@mustafaaldhaifi/auth-config";
import { contactFields, resolveContact } from "../../validate/request";
import { deviceFields, forbiddenField, loginPassword, verificationFields } from "./common";

const passwordFields = z.object({
  provider: forbiddenField,
  id_token: forbiddenField,
  link_password: forbiddenField,
  ...verificationFields,
  // NOTE: Preserve the order of validation errors for platform, credentials and device details.
  platform_id: deviceFields.platform_id,
  ...contactFields,
  password: loginPassword,
  device_detail: deviceFields.device_detail,
});

// NOTE: Extend only password login. Verification and recovery still require a contact.
const username = z.string().transform((value, ctx) => {
  const normalized = normalizeUsername(value);
  if (!normalized) {
    ctx.addIssue({ code: "custom", message: "Invalid login identifier" });
    return z.NEVER;
  }
  return { type: "username" as const, value: normalized };
});

export const passwordLoginSchema = z.union([
  passwordFields.transform(resolveContact),
  passwordFields.extend({ email: forbiddenField, identifier: username }),
]);
