import type { NextRequest } from "next/server";
import { z } from "zod";
import { ERRORS } from "./lib/auth/errors/codes";
import { errorResponse } from "./lib/auth/errors/requests";
import { readRequestContext } from "./lib/auth/request/read-request-context";
import { platformSchema } from "./lib/auth/validate/request";
import { validateSession } from "./lib/auth/validate/session";

const contextSchema = z.object({ platform_id: platformSchema });

export type VerifiedSession = { userId: string; sessionId: string };

/**
 * Authenticate a JSON request without consuming the host handler's body.
 * 1. Resolve installation and trusted browser origin from a copy.
 * 2. Verify the token, device binding and live database session.
 * 3. Fail closed on infrastructure errors without exposing internals.
 */
export async function requireSession(request: NextRequest): Promise<VerifiedSession | Response> {
  try {
    // STEP 1: Never accept user or session identity from submitted fields.
    if (request.bodyUsed) return errorResponse(ERRORS.VALIDATION_INVALID_JSON);
    const context = await readRequestContext(request, contextSchema, { preserveBody: true });
    if (context instanceof Response) return context;

    // STEP 2: Reuse the same checks as the protected account handlers.
    return await validateSession(request, context.body.platform_id, context.installationId);
  } catch {
    // STEP 3: A service outage must not trigger local session removal.
    return errorResponse(ERRORS.SYSTEM_SESSION_UNAVAILABLE);
  }
}
