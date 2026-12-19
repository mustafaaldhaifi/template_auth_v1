import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { Devices_T_MS } from "../../../../lib/auth/database/devices";
import { readCredentials } from "../../../../lib/auth/read-credentials";
import { issueSession, refreshSession } from "../../../../lib/auth/session";
import { getUser } from "../../../../lib/db/neon/db";
import { ERRORS } from "../../../../lib/errors/codes";
import { errorResponse } from "../../../../lib/errors/requests";

/**
 * Authenticate credentials or rotate an existing session.
 * 1. Validate the request and select the platform-specific installation ID.
 * 2. Refresh a bound session or authenticate before registering the device.
 * 3. Return bearer credentials and protect browser refresh tokens with HttpOnly.
 * 4. Fail closed when a dependency is unavailable.
 */
export async function POST(request: NextRequest): Promise<Response> {
  try {
    // STEP 1: Only password login can start on a new installation.
    const credentials = await readCredentials(request);
    if (credentials instanceof Response) return credentials;
    const { installation_id: selected, platform_id: platform } = credentials;
    const installationId = selected ?? randomUUID();
    const browser = platform === 3;

    // STEP 2: Rotate an existing session or authenticate before creating a device.
    let tokens;
    if (credentials.grant_type === "refresh_token") {
      tokens = await refreshSession(credentials.refresh_token, installationId, platform);
    } else {
      const email = credentials.identifier ?? credentials.email!;
      const user = await getUser(email, credentials.password);
      if (!user) return errorResponse(ERRORS.AUTH_INVALID_CREDENTIALS);
      await Devices_T_MS.getOrCreate(installationId, platform, credentials.device_detail);
      tokens = await issueSession(user.id, installationId, platform);
    }
    if (!tokens) return errorResponse(ERRORS.AUTH_REFRESH_TOKEN_INVALID);

    // STEP 3: Protected routes expect Authorization: Bearer on every platform.
    const response = NextResponse.json({
      access_token: tokens.accessToken,
      token_type: "Bearer",
      expires_in: tokens.expiresIn,
      ...(!browser && { installation_id: installationId, refresh_token: tokens.refreshToken }),
    }, { headers: { "Cache-Control": "no-store" } });
    if (browser) {
      const secure = process.env.NODE_ENV === "production" || request.nextUrl.protocol === "https:";
      if (!selected) {
        response.cookies.set("installation_id", installationId, {
          httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: 31536000,
        });
      }
      response.cookies.set("refresh_token", tokens.refreshToken, {
        httpOnly: true, secure, sameSite: "strict", path: "/api/login", maxAge: tokens.refreshSeconds,
      });
    }
    return response;
  } catch (error) {
    // STEP 4: Never log credentials, tokens, or database parameters.
    console.error("Login unavailable", error instanceof Error ? error.name : "UnknownError");
    return errorResponse(ERRORS.SYSTEM_LOGIN_UNAVAILABLE);
  }
}
