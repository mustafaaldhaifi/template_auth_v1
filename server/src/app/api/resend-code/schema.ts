import { z } from "zod";
import { signupAttemptFields } from "../../../../lib/validate/request";

export const resendCodeSchema = z.object(signupAttemptFields);
export type ResendCodeInput = z.infer<typeof resendCodeSchema>;
