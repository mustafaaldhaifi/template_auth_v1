import type { NextRequest } from "next/server";
import { z } from "zod";
import { hasTrustedOrigin } from "../auth/browser-origin";
import { AuthSessions_T_MS } from "../auth/database/auth_sessions";
import { readRequestContext } from "../auth/read-request-context";
import { platformSchema } from "../validate/request";
import { checkJWT } from "./jwtms";
import { ERRORS } from "../errors/codes";
import { errorResponse } from "../errors/requests";

const protectedRequestSchema = z.looseObject({ platform_id: platformSchema });

type AuthenticatedRequest = { user_id: string; body: Record<string, unknown> };

/**
 * Authenticates a browser cookie or native bearer token.
 * 1. Resolve the platform and required installation ID.
 * 2. Check browser origin and use only the platform's credential source.
 * 3. Verify the JWT against the installation ID.
 * 4. Require a live session matching the user, installation, and platform.
 */
export async function authenticateRequest(
  request: NextRequest,
): Promise<AuthenticatedRequest | Response> {
  // STEP 1: Resolve and validate the platform-specific installation ID.
  const context = await readRequestContext(request, protectedRequestSchema);
  if (context instanceof Response) return context;
  const { body, installationId: installation_id } = context;

  // STEP 2: Never fall back to a cookie for a native request or a header for a browser.
  const browser = body.platform_id === 3;
  if (browser && !hasTrustedOrigin(request)) return errorResponse(ERRORS.AUTH_ORIGIN_REJECTED);
  const token = browser
    ? request.cookies.get("access_token")?.value
    : /^Bearer (\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token) return errorResponse(ERRORS.AUTH_TOKEN_REQUIRED);

  // STEP 3: Verify the token against the resolved installation ID.
  const result = await checkJWT(token, installation_id);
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
