import type { AuthAction, AuthRequest } from "@mustafaaldhaifi/auth-types";
import type { z } from "zod";
import type { loginSchema } from "../login/schemas";
import type { registerSchema } from "../../../handlers/register/schema";
import type { resendCodeSchema } from "../../../handlers/resend-code/schema";
import type { verifyCodeSchema } from "../../../handlers/verify-code/schema";
import type { forgotPasswordSchema } from "../../../handlers/forgot-password/schema";
import type { resetPasswordSchema } from "../../../handlers/reset-password/schema";
import type { refreshRequestSchema } from "../../../handlers/refresh-token/schema";
import type { RequestBody as ProfileBody } from "../../../handlers/profile/route";
import type { RequestBody as SessionsBody } from "../../../handlers/sessions/route";
import type { RequestBody as LogoutBody } from "../../../handlers/logout/route";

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
