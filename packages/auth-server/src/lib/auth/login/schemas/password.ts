import { z } from "zod";
import { contactFields, resolveContact } from "../../validate/request";
import { deviceFields, forbiddenField, loginPassword, verificationFields } from "./common";

export const passwordLoginSchema = z.object({
  provider: forbiddenField,
  id_token: forbiddenField,
  link_password: forbiddenField,
  ...verificationFields,
  // NOTE: Preserve the order of validation errors for platform, credentials and device details.
  platform_id: deviceFields.platform_id,
  ...contactFields,
  password: loginPassword,
  device_detail: deviceFields.device_detail,
}).transform(resolveContact);
