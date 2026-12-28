import { z } from "zod";
import { signupAttemptFields, verificationCodeSchema } from "../../../../lib/auth/validate/request";

export const verifyCodeSchema = z.object({
  ...signupAttemptFields,
  code: verificationCodeSchema,
});

export type VerifyCodeInput = z.infer<typeof verifyCodeSchema>;
