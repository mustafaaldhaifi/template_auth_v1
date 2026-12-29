import type { RefreshResponse } from "@musta/auth-types";
import { NextResponse, type NextRequest } from "next/server";
import { readRefreshToken } from "../../../../lib/auth/sessions/read-refresh-token";
import { rotateSession } from "../../../../lib/auth/sessions/session";
import { ERRORS } from "../../../../lib/auth/errors/codes";
import { errorResponse } from "../../../../lib/auth/errors/requests";
import { logServerError } from "../../../../lib/auth/errors/server-log";

/**
 * Rotate access and refresh tokens on the same stored session.
 * 1. Require a signed expired JWT and a matching active refresh session.
 * 2. Sign replacement credentials and atomically replace the presented digest.
 * 3. Return updated deadlines with native credentials or HttpOnly browser cookies.
 * 4. Log sanitized dependency failures and return a hidden service error.
 */
export async function POST(request: NextRequest): Promise<Response> {
  const privateValues: string[] = [];
  try {
    // STEP 1: Verify both credentials before attempting any database update.
    const credentials = await readRefreshToken(request);
    if (credentials instanceof Response) return credentials;
    privateValues.push(credentials.refreshToken, credentials.userId, credentials.installationId);

    // STEP 2: Only the request holding the current refresh token may rotate it.
    const tokens = await rotateSession(credentials);
    if (!tokens) return errorResponse(ERRORS.AUTH_REFRESH_TOKEN_INVALID);
    privateValues.push(tokens.accessToken, tokens.refreshToken);

    // STEP 3: Preserve the login transport policy for each platform.
    const headers = { "Cache-Control": "no-store" };
    if (credentials.platform !== 3) {
      return NextResponse.json<RefreshResponse>({
        access_token: tokens.accessToken,
        ...tokens.metadata,
        installation_id: credentials.installationId,
        refresh_token: tokens.refreshToken,
      }, { headers });
    }
    const response = NextResponse.json<RefreshResponse>({ success: true, ...tokens.metadata }, { headers });
    const cookie = {
      httpOnly: true, secure: true, sameSite: "strict",
      expires: new Date(tokens.sessionExpiresAt * 1000),
    } as const;
    response.cookies.set("access_token", tokens.accessToken, { ...cookie, path: "/api" });
    response.cookies.set("session", tokens.refreshToken, { ...cookie, path: "/api/refresh-token" });
    return response;
  } catch (error) {
    // STEP 4: Do not return provider messages or token values to clients.
    logServerError("Token refresh unavailable", error, "token_rotation", privateValues);
    return errorResponse(ERRORS.SYSTEM_SESSION_UNAVAILABLE, { hideDetails: true });
  }
}
