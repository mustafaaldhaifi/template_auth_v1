import type { SessionsResponse, SessionAction, RequestContext } from "@musta/auth-types";
import { AUTH_FEATURES } from "../../../../../shared/auth-features";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { AuthSessions_T_MS } from "../../../../lib/auth/database/auth_sessions";
import { ERRORS } from "../../../../lib/auth/errors/codes";
import { errorResponse } from "../../../../lib/auth/errors/requests";
import { readRequestContext } from "../../../../lib/auth/request/read-request-context";
import { platformSchema } from "../../../../lib/auth/validate/request";
import { validateSession } from "../../../../lib/auth/validate/session";

const schema = z.discriminatedUnion("action", [
  z.object({ platform_id: platformSchema, action: z.literal("list") }),
  z.object({ platform_id: platformSchema, action: z.literal("revoke"), session_id: z.string().regex(/^[1-9]\d{0,18}$/) }),
  z.object({ platform_id: platformSchema, action: z.literal("revoke_others") }),
]) satisfies z.ZodType<SessionAction & RequestContext>;

export type RequestBody = z.input<typeof schema>;

/**
 * Manage sessions for the authenticated account.
 * 1. Validate the request, management access and current session.
 * 2. Apply an explicit revocation, protecting the caller's session.
 * 3. Return the remaining sessions without caching personal data.
 */
export async function POST(request: NextRequest): Promise<Response> {
  try {
    // STEP 1: Check management access before resolving the session.
    const context = await readRequestContext(request, schema);
    if (context instanceof Response) return context;
    if (!AUTH_FEATURES.sessionManagement) {
      return errorResponse(ERRORS.FEATURE_DISABLED);
    }
    const { body, installationId } = context;
    const session = await validateSession(request, body.platform_id, installationId);
    if (session instanceof Response) return session;
    const { userId, sessionId } = session;

    // STEP 2: A missing single target must never fall back to bulk revocation.
    if (body.action === "revoke") {
      if (body.session_id === sessionId) return errorResponse(ERRORS.VALIDATION_FAILED);
      await AuthSessions_T_MS.revokeOther(userId, sessionId, body.session_id);
    } else if (body.action === "revoke_others") {
      await AuthSessions_T_MS.revokeOther(userId, sessionId, "others");
    }

    // STEP 3: Reject a session that ended while the request was in flight.
    const sessions = await AuthSessions_T_MS.listActive(userId, sessionId);
    if (!sessions.some(row => row.is_current)) return errorResponse(ERRORS.AUTH_SESSION_INVALID);
    return Response.json({ sessions } satisfies SessionsResponse, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return errorResponse(ERRORS.SYSTEM_INTERNAL_ERROR);
  }
}
