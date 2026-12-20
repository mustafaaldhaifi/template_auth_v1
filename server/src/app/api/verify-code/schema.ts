import { z } from "zod";
import { signupAttemptFields } from "../../../../lib/auth/validate/request";

export const verifyCodeSchema = z.object({
  ...signupAttemptFields,
  code: z.string().regex(/^[0-9]{6}$/),
});

export type VerifyCodeInput = z.infer<typeof verifyCodeSchema>;
