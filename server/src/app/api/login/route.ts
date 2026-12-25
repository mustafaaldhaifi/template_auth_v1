import { NextResponse, type NextRequest } from "next/server";
import { loginSchema } from "./schema";
import { verifyTurnstile } from "../../../../lib/auth/security/turnstile";
import { readRequestContext } from "../../../../lib/auth/request/read-request-context";
import { issueSession } from "../../../../lib/auth/sessions/session";
import { getUser } from "../../../../lib/db/neon/db";
import { ERRORS } from "../../../../lib/auth/errors/codes";
import { errorResponse } from "../../../../lib/auth/errors/requests";
import { logServerError } from "../../../../lib/auth/errors/server-log";

/**
 * Start a new session with an email address and password.
 * 1. Validate credentials, resolve the installation and check browser origin.
 * 2. Verify Turnstile and the password before issuing a session.
 * 3. Set HttpOnly cookies for browsers or return credentials to native apps.
 * 4. Log sanitized diagnostics and return a hidden error when a dependency fails.
 */
export async function POST(request: NextRequest): Promise<Response> {
  let stage = "request_validation";
  const privateValues: string[] = [];
  try {
    // STEP 1: Reject cross-origin browser login before starting a session.
    const context = await readRequestContext(request, loginSchema, { allowNewInstallation: true });
    if (context instanceof Response) return context;
    const { body: credentials, installationId, generated, browser } = context;
    const platform = credentials.platform_id;

    // STEP 2: Require a fresh challenge before every password check.
    const email = credentials.identifier ?? credentials.email!;
    privateValues.push(email, credentials.password, installationId);
    stage = "login_challenge";
    const failure = await verifyTurnstile(credentials.turnstile_token, "login");
    if (failure) return failure;
    stage = "credentials_verification";
    const user = await getUser(email, credentials.password);
    if (!user) return errorResponse(ERRORS.AUTH_INVALID_CREDENTIALS);
    privateValues.push(user.id);
    stage = "session_creation";
    const tokens = await issueSession(user.id, installationId, platform, credentials.device_detail);
    if (!tokens) return errorResponse(ERRORS.DEVICE_INSTALLATION_INVALID);
    privateValues.push(tokens.accessToken, tokens.refreshToken);
    stage = "response_creation";

    // STEP 3: Only native apps receive tokens in the response body.
    const headers = { "Cache-Control": "no-store" };
    if (!browser) {
      return NextResponse.json({
        access_token: tokens.accessToken,
        expires_in: tokens.expiresIn,
        installation_id: installationId,
        refresh_token: tokens.refreshToken,
      }, { headers });
    }

    const response = NextResponse.json({installationId:installationId, success: true, expires_in: tokens.expiresIn }, { headers });
    const cookie = { httpOnly: true, secure: true, sameSite: "strict" } as const;
    if (generated) {
      response.cookies.set("installation_id", installationId, {
        ...cookie, sameSite: "lax", path: "/", maxAge: 31536000,
      });
    }
    response.cookies.set("access_token", tokens.accessToken, {
      // NOTE: Retain the expired JWT for refresh verification. Its signed exp still limits API access.
      ...cookie, path: "/api", maxAge: tokens.refreshSeconds,
    });
    response.cookies.set("session", tokens.refreshToken, {
      ...cookie, path: "/api/refresh-token", maxAge: tokens.refreshSeconds,
    });
    return response;
  } catch (error) {
    // STEP 4: Never log credentials, tokens, or database parameters.
    logServerError("Login unavailable", error, stage, privateValues);
    return errorResponse(ERRORS.SYSTEM_LOGIN_UNAVAILABLE, { hideDetails: true });
  }
}
