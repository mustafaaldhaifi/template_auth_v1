import type { NextRequest } from "next/server";
import { z } from "zod";
import { Users_T_MS } from "../../../../lib/auth/database/users";
import { ERRORS } from "../../../../lib/auth/errors/codes";
import { errorResponse } from "../../../../lib/auth/errors/requests";
import { readRequestContext } from "../../../../lib/auth/request/read-request-context";
import { platformSchema } from "../../../../lib/auth/validate/request";
import { validateSession } from "../../../../lib/auth/validate/session";

const profileSchema = z.object({ platform_id: platformSchema });

/**
 * Return the current user's profile.
 * 1. Validate the request and require an existing installation.
 * 2. Authenticate the session and load only its owner's profile.
 * 3. Prevent caching and hide internal failures.
 */
export async function POST(request: NextRequest): Promise<Response> {
  try {
    // STEP 1: Reject invalid device context before authentication.
    const context = await readRequestContext(request, profileSchema);
    if (context instanceof Response) return context;

    // STEP 2: Only the signed token determines which account to read.
    const session = await validateSession(request, context.body.platform_id, context.installationId);
    if (session instanceof Response) return session;
    const profile = await Users_T_MS.readProfile(session.userId);
    if (!profile) return errorResponse(ERRORS.AUTH_SESSION_INVALID);

    // STEP 3: Keep personal data out of caches and database errors out of responses.
    return Response.json(profile, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return errorResponse(ERRORS.SYSTEM_INTERNAL_ERROR);
  }
}
