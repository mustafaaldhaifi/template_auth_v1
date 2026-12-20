import { z } from "zod";
import { platformSchema } from "../../../../lib/auth/validate/request";

export const refreshRequestSchema = z.object({
  platform_id: platformSchema,
  refresh_token: z.unknown().optional(),
});

export const refreshTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
