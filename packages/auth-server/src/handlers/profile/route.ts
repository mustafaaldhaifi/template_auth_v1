import { normalizeUsername } from "@mustafaaldhaifi/auth-config";
import { AUTH_FEATURES } from "../../features";
import { SERVER_CONFIG } from "../../lib/config/constants";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { deleteAccount } from "../../lib/auth/account-deletion";
import { Users_T_MS } from "../../lib/auth/database/users";
import { ERRORS } from "../../lib/auth/errors/codes";
import { errorResponse } from "../../lib/auth/errors/requests";
import { readRequestContext } from "../../lib/auth/request/read-request-context";
import { phoneSchema, platformSchema, uuidSchema } from "../../lib/auth/validate/request";
import { validateSession } from "../../lib/auth/validate/session";
import { linkGoogle } from "../../lib/auth/google";
import { requestPhone, verifyPhone } from "../../lib/auth/profile-phone";

const profileSchema = z.discriminatedUnion("action", [
  z.object({
    platform_id: platformSchema, action: z.literal("delete_account"),
    password: z.string().min(1).max(SERVER_CONFIG.validation.passwordMaxLength).optional(),
    id_token: z.string().min(1).max(SERVER_CONFIG.validation.googleTokenMaxLength).optional(),
  }),
  z.object({ platform_id: platformSchema, action: z.literal("get").optional() }),
  z.object({ platform_id: platformSchema, action: z.literal("set_username"), username: z.string() }),
  z.object({ platform_id: platformSchema, action: z.literal("add_phone"), phone: phoneSchema }),
  z.object({
    platform_id: platformSchema, action: z.literal("verify_phone"), phone: phoneSchema,
    code_identifier: uuidSchema, code: z.string().regex(new RegExp(`^\\d{${SERVER_CONFIG.verification.codeLength}}$`)),
  }),
  z.object({
    platform_id: platformSchema, action: z.literal("link_google"),
    id_token: z.string().min(1).max(SERVER_CONFIG.validation.googleTokenMaxLength),
    password: z.string().min(1).max(SERVER_CONFIG.validation.passwordMaxLength).optional(),
  }),
]);

export type RequestBody = z.input<typeof profileSchema>;

/**
 * Read or update a profile, or request logical deletion.
 * 1. Validate the installation, browser origin and requested profile action.
 * 2. Authenticate the session before handling username changes, additions or reauthenticated deletion.
 * 3. Return only the owner's profile for explicit and legacy reads.
 */
export async function POST(request: NextRequest): Promise<Response> {
  try {
    // STEP 1: Reject disabled profile actions before authenticating the session.
    const context = await readRequestContext(request, profileSchema);
    if (context instanceof Response) return context;
    if ((context.body.action === "delete_account" && (!AUTH_FEATURES.accountDeletion || (context.body.id_token && !AUTH_FEATURES.googleLogin))) ||
        ((context.body.action === "add_phone" || context.body.action === "verify_phone") && !AUTH_FEATURES.phoneLogin) ||
        (context.body.action === "link_google" && !AUTH_FEATURES.googleLogin)) {
      return errorResponse(ERRORS.FEATURE_DISABLED);
    }

    // STEP 2: Only the signed token determines which account to read.
    const session = await validateSession(request, context.body.platform_id, context.installationId);
    if (session instanceof Response) return session;
    const { body, installationId } = context;
    if (body.action === "set_username") {
      if (!AUTH_FEATURES.usernameLogin) return errorResponse(ERRORS.FEATURE_DISABLED);
      const username = normalizeUsername(body.username);
      if (!username) return errorResponse(ERRORS.USERNAME_INVALID);
      const result = await Users_T_MS.setUsername(session.userId, username);
      return result === "SAVED" ? Response.json({ success: true }) : errorResponse(ERRORS[result]);
    }
    if (body.action === "delete_account") {
      return await deleteAccount(session, body, context.browser);
    }
    if (body.action === "add_phone") return await requestPhone(session, installationId, body.phone);
    if (body.action === "verify_phone") {
      return await verifyPhone(session, installationId, body.phone, body.code_identifier, body.code);
    }
    if (body.action === "link_google") {
      return await linkGoogle(session.userId, session.sessionId, body.id_token, body.password);
    }

    // STEP 3: Keep personal data out of caches and database errors out of responses.
    const profile = await Users_T_MS.readProfile(session.userId);
    if (!profile) return errorResponse(ERRORS.AUTH_SESSION_INVALID);

    return Response.json(profile, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return errorResponse(ERRORS.SYSTEM_INTERNAL_ERROR);
  }
}
