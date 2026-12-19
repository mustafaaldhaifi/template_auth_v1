import { NextResponse, type NextRequest } from "next/server";
import { Devices_T_MS } from "../../../../lib/auth/database/devices";
import { loginSchema } from "../../../../lib/auth/read-credentials";
import { readRequestContext } from "../../../../lib/auth/read-request-context";
import { issueSession } from "../../../../lib/auth/session";
import { getUser } from "../../../../lib/db/neon/db";
import { ERRORS } from "../../../../lib/errors/codes";
import { errorResponse } from "../../../../lib/errors/requests";

/**
 * Start a new session with an email address and password.
 * 1. Validate the request and select the platform-specific installation ID.
 * 2. Verify the password before registering the device and creating a session.
 * 3. Return bearer credentials and protect browser refresh tokens with HttpOnly.
 * 4. Fail closed when a dependency is unavailable.
 */
export async function POST(request: NextRequest): Promise<Response> {
  try {
    // STEP 1: Read the validated credentials and resolved installation.
    const context = await readRequestContext(request, loginSchema, true);
    if (context instanceof Response) return context;
    const { body: credentials, installationId, generated } = context;
    const platform = credentials.platform_id;
    const browser = platform === 3;

    // STEP 2: Reject invalid credentials before writing device or session records.
    const email = credentials.identifier ?? credentials.email!;
    const user = await getUser(email, credentials.password);
    if (!user) return errorResponse(ERRORS.AUTH_INVALID_CREDENTIALS);
    await Devices_T_MS.getOrCreate(installationId, platform, credentials.device_detail);
    const tokens = await issueSession(user.id, installationId, platform);
    if (!tokens) return errorResponse(ERRORS.SYSTEM_LOGIN_UNAVAILABLE);

    // STEP 3: Protected routes expect Authorization: Bearer on every platform.
    const response = NextResponse.json({
      access_token: tokens.accessToken,
      token_type: "Bearer",
      expires_in: tokens.expiresIn,
      ...(!browser && { installation_id: installationId, refresh_token: tokens.refreshToken }),
    }, { headers: { "Cache-Control": "no-store" } });
    if (browser) {
      const secure = process.env.NODE_ENV === "production" || request.nextUrl.protocol === "https:";
      if (generated) {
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
