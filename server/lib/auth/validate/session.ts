import type { NextRequest } from "next/server";
import { AuthSessions_T_MS } from "../database/auth_sessions";
import { ERRORS } from "../errors/codes";
import { errorResponse } from "../errors/requests";
import { checkJWT } from "../jwt/jwtms";
import { hasTrustedOrigin } from "../security/browser-origin";

/**
 * Authenticate a protected request using its validated device context.
 * 1. Read the platform credential and check browser origin.
 * 2. Reject invalid, mismatched or expired access tokens.
 * 3. Return the signed identity only for an active session on this device.
 */
export async function validateSession(request: NextRequest, platform: 1 | 2 | 3, installationId: string) {
  // STEP 1: Browser requests must use the HttpOnly access cookie.
  const browser = platform === 3;
  if (browser && !hasTrustedOrigin(request)) return errorResponse(ERRORS.AUTH_ORIGIN_REJECTED);
  const token = browser
    ? request.cookies.get("access_token")?.value
    : /^Bearer (\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token) return errorResponse(ERRORS.AUTH_TOKEN_REQUIRED);

  // STEP 2: Verify the signature and installation before querying the session.
  const claims = await checkJWT(token, installationId);
  if (claims.error === "invalid") return errorResponse(ERRORS.AUTH_TOKEN_INVALID);
  if (claims.error === "installation_mismatch") return errorResponse(ERRORS.AUTH_TOKEN_DEVICE_MISMATCH);
  if (claims.error === "expired") return errorResponse(ERRORS.AUTH_TOKEN_EXPIRED);

  // STEP 3: A signed token can outlive a revoked session.
  const active = await AuthSessions_T_MS.isActive(claims.session_id, claims.user_id, installationId, platform);
  if (!active) return errorResponse(ERRORS.AUTH_SESSION_INVALID);
  return { userId: claims.user_id, sessionId: claims.session_id };
}
