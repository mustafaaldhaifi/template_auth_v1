import type { NextRequest } from "next/server";
import { z } from "zod";
import { AuthSessions_T_MS } from "../auth/database/auth_sessions";
import { readRequestContext } from "../auth/read-request-context";
import { platformSchema } from "../validate/request";
import { checkJWT } from "./jwtms";
import { ERRORS } from "../errors/codes";
import { errorResponse } from "../errors/requests";

const protectedRequestSchema = z.looseObject({ platform_id: platformSchema });

type AuthenticatedRequest = { user_id: string; body: Record<string, unknown> };

/**
 * Authenticates a request using its bearer JWT and installation ID.
 * 1. Require a bearer token.
 * 2. Validate the JSON body and resolve the required installation ID.
 * 3. Verify the JWT against the installation ID.
 * 4. Require a live session matching the user, installation, and platform.
 */
export async function authenticateRequest(
  request: NextRequest,
): Promise<AuthenticatedRequest | Response> {
  // STEP 1: Reject missing bearer credentials before parsing the request.
  const bearer = /^Bearer (\S+)$/i.exec(request.headers.get("authorization") ?? "");
  if (!bearer) {
    return errorResponse(ERRORS.AUTH_TOKEN_REQUIRED);
  }

  // STEP 2: Resolve and validate the platform-specific installation ID.
  const context = await readRequestContext(request, protectedRequestSchema);
  if (context instanceof Response) return context;
  const { body, installationId: installation_id } = context;

  // STEP 3: Verify the token against the resolved installation ID.
  const result = await checkJWT(bearer[1], installation_id);
  if (result.error !== null) {
    if (result.error === "expired") return errorResponse(ERRORS.AUTH_TOKEN_EXPIRED);
    if (result.error === "installation_mismatch") return errorResponse(ERRORS.AUTH_TOKEN_DEVICE_MISMATCH);
    return errorResponse(ERRORS.AUTH_TOKEN_INVALID);
  }

  // STEP 4: Check revocation and expiry even when the JWT signature is valid.
  try {
    if (!await AuthSessions_T_MS.isActive(result.session_id, result.user_id, installation_id, body.platform_id)) {
      return errorResponse(ERRORS.AUTH_SESSION_INVALID);
    }
  } catch {
    return errorResponse(ERRORS.SYSTEM_SESSION_UNAVAILABLE);
  }
  return { user_id: result.user_id, body: { ...body, installation_id } };
}
