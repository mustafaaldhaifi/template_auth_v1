import type { AuthAction, AuthRequest } from "@musta/auth-types";
import type { z } from "zod";
import type { loginSchema } from "../login/schemas";
import type { registerSchema } from "../../../src/app/api/register/schema";
import type { resendCodeSchema } from "../../../src/app/api/resend-code/schema";
import type { verifyCodeSchema } from "../../../src/app/api/verify-code/schema";
import type { forgotPasswordSchema } from "../../../src/app/api/forgot-password/schema";
import type { resetPasswordSchema } from "../../../src/app/api/reset-password/schema";
import type { refreshRequestSchema } from "../../../src/app/api/refresh-token/schema";
import type { RequestBody as ProfileBody } from "../../../src/app/api/profile/route";
import type { RequestBody as SessionsBody } from "../../../src/app/api/sessions/route";
import type { RequestBody as LogoutBody } from "../../../src/app/api/logout/route";

// Compare wire inputs before Zod normalizes identifiers or supplies defaults.
type ServerInputs = {
  login: z.input<typeof loginSchema>;
  register: z.input<typeof registerSchema>;
  "resend-code": z.input<typeof resendCodeSchema>;
  "verify-code": z.input<typeof verifyCodeSchema>;
  "forgot-password": z.input<typeof forgotPasswordSchema>;
  "reset-password": z.input<typeof resetPasswordSchema>;
  "refresh-token": z.input<typeof refreshRequestSchema>;
  logout: LogoutBody;
  profile: ProfileBody;
  sessions: SessionsBody;
};

// Older clients may send additional formats. Every current client request must be accepted.
type Accepted<T extends ServerInputs> = T;
export type ClientRequests = Accepted<{ [A in AuthAction]: AuthRequest<A> }>;
