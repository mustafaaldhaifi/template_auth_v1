import { NextResponse, type NextRequest } from "next/server";
import { loginSchema } from "./schema";
import { authenticateGoogle } from "../../../../lib/auth/google";
import { verifyTurnstile } from "../../../../lib/auth/security/turnstile";
import { readRequestContext } from "../../../../lib/auth/request/read-request-context";
import { issueSession } from "../../../../lib/auth/sessions/session";
import { restorationPrompt } from "../../../../lib/auth/account-deletion";
import { getUser } from "../../../../lib/db/neon/db";
import { ERRORS } from "../../../../lib/auth/errors/codes";
import { errorResponse } from "../../../../lib/auth/errors/requests";
import { logServerError } from "../../../../lib/auth/errors/server-log";
import { checkRateLimit, requestIp } from "../../../../lib/security/rate-limiter";

/**
 * Start a session with Google or an existing password.
 * 1. Limit requests by IP before reading the body.
 * 2. Validate the request and limit existing installations independently.
 * 3. Verify the form challenge and authenticate before checking restoration and issuing a session.
 * 4. Set HttpOnly cookies for browsers or return credentials to native apps.
 * 5. Log sanitized diagnostics and return a hidden error when a dependency fails.
 */
export async function POST(request: NextRequest): Promise<Response> {
  let stage = "login_ip_limit";
  const privateValues: string[] = [];
  try {
    // STEP 1: Count all login requests, including malformed submissions.
    const ip = requestIp(request.headers);
    privateValues.push(ip);
    const ipLimit = await checkRateLimit("login", { ip });
    if (ipLimit) return ipLimit;

    // STEP 2: A newly generated ID is not retained by the client until login succeeds.
    stage = "request_validation";
    const context = await readRequestContext(request, loginSchema, { allowNewInstallation: true });
    if (context instanceof Response) return context;
    const { body: credentials, installationId, generated, browser } = context;
    const platform = credentials.platform_id;

    privateValues.push(installationId);
    if (credentials.provider === "google") privateValues.push(credentials.id_token, credentials.link_password ?? "");
    else privateValues.push(credentials.identifier.value, credentials.password);
    if (!generated) {
      stage = "login_device_limit";
      const deviceLimit = await checkRateLimit("login", { device: installationId });
      if (deviceLimit) return deviceLimit;
    }

    // STEP 3: A rejected challenge must not consume an identifier attempt.
    stage = "login_challenge";
    const failure = await verifyTurnstile(credentials.turnstile_token,
      credentials.provider === "google" ? credentials.source : "login");
    if (failure) return failure;
    stage = "credentials_verification";
    const user = credentials.provider === "google"
      ? await authenticateGoogle(credentials.id_token, credentials.link_password, !!credentials.action)
      : await checkRateLimit("login", { value: credentials.identifier.value },
          () => getUser(credentials.identifier.value, credentials.password));
    if (user instanceof Response) return user;
    if (!user) return errorResponse(ERRORS.AUTH_INVALID_CREDENTIALS);
    privateValues.push(user.id);
    // NOTE: Only proven credentials may reveal a disabled account or its restoration deadline.
    if (user.disabled) {
      if (!credentials.action) return await restorationPrompt(user.id);
    } else if (credentials.action) {
      return errorResponse(ERRORS.ACCOUNT_DISABLED);
    }
    stage = "session_creation";
    const tokens = await issueSession(user.id, installationId, platform, credentials.device_detail, credentials.restore_before);
    if (!tokens) return errorResponse(credentials.action ? ERRORS.ACCOUNT_DISABLED : ERRORS.DEVICE_INSTALLATION_INVALID);
    privateValues.push(tokens.accessToken, tokens.refreshToken);
    stage = "response_creation";

    // STEP 4: Share local restoration metadata but keep browser tokens in HttpOnly cookies.
    const headers = { "Cache-Control": "no-store" };
    if (!browser) {
      return NextResponse.json({
        access_token: tokens.accessToken,
        ...tokens.metadata,
        installation_id: installationId,
        refresh_token: tokens.refreshToken,
      }, { headers });
    }

    const response = NextResponse.json({ installationId, success: true, ...tokens.metadata }, { headers });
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
    // STEP 5: Never log credentials, tokens, or database parameters.
    logServerError("Login unavailable", error, stage, privateValues);
    return errorResponse(ERRORS.SYSTEM_LOGIN_UNAVAILABLE, { hideDetails: true });
  }
}
