import { z } from "zod";
import { googleLoginSchema } from "../../../../lib/auth/login/schemas/google";
import { passwordLoginSchema } from "../../../../lib/auth/login/schemas/password";
import { validateRestoration } from "../../../../lib/auth/login/schemas/restoration";

export const loginSchema = z.union([passwordLoginSchema, googleLoginSchema]).refine(validateRestoration, {
  path: ["action"],
  message: "Restore requires the original deadline and existing login credentials",
});

export type LoginInput = z.infer<typeof loginSchema>;
