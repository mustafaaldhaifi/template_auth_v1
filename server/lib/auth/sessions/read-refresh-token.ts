import type { NextRequest } from "next/server";
import { createHash } from "node:crypto";
import { AuthSessions_T_MS } from "../database/auth_sessions";
import { logServerError } from "../errors/server-log";
import { refreshRequestSchema, refreshTokenSchema } from "../../../src/app/api/refresh-token/schema";
import { ERRORS } from "../errors/codes";
import { errorResponse } from "../errors/requests";
import { hasTrustedOrigin } from "../security/browser-origin";
import { readRequestContext } from "../request/read-request-context";
import { checkJWT } from "../jwt/jwtms";

/**
 * Read refresh credentials and verify that the access JWT has expired.
 * 1. Require a valid request and existing installation ID.
 * 2. Select the browser cookie or native request body, rejecting cross-origin browser requests.
 * 3. Validate the refresh format and read the access token from its platform source.
 * 4. Require a valid signature, matching installation, and expired access JWT.
 * 5. Match the refresh digest to a live session and the signed access-token identity.
 */
export async function readRefreshToken(request: NextRequest) {
  // STEP 1: Refresh requests must never generate a new installation.
  const context = await readRequestContext(request, refreshRequestSchema);
  if (context instanceof Response) return context;
  const { body, installationId } = context;

  // STEP 2: Browser JSON must never substitute for a missing HttpOnly cookie.
  const browser = body.platform_id === 3;
  if (browser && !hasTrustedOrigin(request)) return errorResponse(ERRORS.AUTH_ORIGIN_REJECTED);
  const value = browser ? request.cookies.get("session")?.value : body.refresh_token;

  // STEP 3: Validate the refresh format before checking the access JWT.
  const token = refreshTokenSchema.safeParse(value);
  if (!token.success) return errorResponse(ERRORS.AUTH_REFRESH_TOKEN_INVALID);
  const accessToken = browser
    ? request.cookies.get("access_token")?.value
    : /^Bearer (\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!accessToken) return errorResponse(ERRORS.AUTH_TOKEN_REQUIRED);

  // STEP 4: checkJWT validates the signature before reporting expiration.
  const access = await checkJWT(accessToken, installationId);
  if (access.error === "invalid") return errorResponse(ERRORS.AUTH_TOKEN_INVALID);
  if (access.error === "installation_mismatch") return errorResponse(ERRORS.AUTH_TOKEN_DEVICE_MISMATCH);
  if (access.error === null) return errorResponse(ERRORS.AUTH_TOKEN_NOT_EXPIRED);
  // STEP 5: Send only the digest to PostgreSQL and reject all session mismatches.
  const tokenHash = createHash("sha256").update(token.data).digest("hex");
  let session;
  try {
    session = await AuthSessions_T_MS.readRefreshSession(
      tokenHash, access.session_id, access.user_id, installationId, body.platform_id,
    );
    if (!session) return errorResponse(ERRORS.AUTH_REFRESH_TOKEN_INVALID);
  } catch (error) {
    logServerError("Refresh verification unavailable", error, "session_validation",
      [token.data, tokenHash, accessToken, installationId, access.user_id]);
    return errorResponse(ERRORS.SYSTEM_SESSION_UNAVAILABLE, { hideDetails: true });
  }
  return {
    refreshToken: token.data, installationId, platform: body.platform_id,
    userId: access.user_id, sessionId: access.session_id,
    expiresAt: session.expiresAt,
  };
}
