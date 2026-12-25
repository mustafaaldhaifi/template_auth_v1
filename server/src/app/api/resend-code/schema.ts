import { z } from "zod";
import { turnstileToken } from "../../../../lib/auth/security/turnstile";
import { signupAttemptFields } from "../../../../lib/auth/validate/request";

export const resendCodeSchema = z.object({ ...signupAttemptFields, turnstile_token: turnstileToken });
export type ResendCodeInput = z.infer<typeof resendCodeSchema>;
