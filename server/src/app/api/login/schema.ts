import { z } from "zod";
import { turnstileToken } from "../../../../lib/auth/security/turnstile";
import { deviceDetailSchema, contactFields, resolveContact, platformSchema } from "../../../../lib/auth/validate/request";

const restoration = {
  action: z.literal("restore_account").optional(),
  restore_before: z.iso.datetime().optional(),
};

const passwordLogin = z.object({
  provider: z.never().optional(),
  id_token: z.never().optional(),
  link_password: z.never().optional(),
  ...restoration,
  turnstile_token: turnstileToken,
  platform_id: platformSchema,
  ...contactFields,
  password: z.string().min(1).max(128),
  device_detail: deviceDetailSchema.optional(),
}).transform(resolveContact);

const googleLogin = z.object({
  provider: z.literal("google"),
  id_token: z.string().trim().min(1).max(8192),
  source: z.enum(["login", "register"]).default("login"),
  link_password: z.string().min(1).max(128).optional(),
  email: z.never().optional(),
  identifier: z.never().optional(),
  password: z.never().optional(),
  platform_id: platformSchema,
  device_detail: deviceDetailSchema.optional(),
  ...restoration,
  turnstile_token: turnstileToken,
});

export const loginSchema = z.union([passwordLogin, googleLogin]).refine(
  input => Boolean(input.action) === Boolean(input.restore_before) &&
    (!input.action || (input.provider !== "google" || (input.source === "login" && !input.link_password))),
  { path: ["action"], message: "Restore requires the original deadline and existing login credentials" },
);
export type LoginInput = z.infer<typeof loginSchema>;
