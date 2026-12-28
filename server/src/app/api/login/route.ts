import { AUTH_FEATURES, contactEnabled } from "../../../../../shared/auth-features";
import type { NextRequest } from "next/server";
import { loginSchema } from "../../../../lib/auth/login/schemas";
import { authenticateLogin } from "../../../../lib/auth/login/login-service";
import { buildLoginResponse, sessionFailureResponse } from "../../../../lib/auth/login/login-response";
import { verifyTurnstile } from "../../../../lib/auth/security/turnstile";
import { readRequestContext } from "../../../../lib/auth/request/read-request-context";
import { issueSession } from "../../../../lib/auth/sessions/session";
import { ERRORS } from "../../../../lib/auth/errors/codes";
import { errorResponse } from "../../../../lib/auth/errors/requests";
import { logLoginError, type LoginStage } from "../../../../lib/auth/errors/login-log";
import { checkIpRateLimit, checkRateLimit } from "../../../../lib/security/rate-limiter";

/**
 * Start a password or Google session, returning early on each failed check.
 * 1. Limit requests by IP before parsing the body.
 * 2. Validate the request, reject disabled methods and limit known installations.
 * 3. Verify the challenge before authenticating and checking account state.
 * 4. Issue a session and build the platform response.
 * 5. Log only the stage, error code and time of unexpected failures and return a generic error.
 */
export async function POST(request: NextRequest): Promise<Response> {
  let stage: LoginStage = "login_ip_limit";
  try {
    // STEP 1: Count malformed submissions against the IP limit too.
    const ipLimit = await checkIpRateLimit("login", request.headers);
    if (ipLimit) return ipLimit;

    // STEP 2: Check feature access before throttling known installations.
    stage = "request_validation";
    const context = await readRequestContext(request, loginSchema, { allowNewInstallation: true });
    if (context instanceof Response) return context;
    const { body: credentials, installationId, generated } = context;
    const enabled = credentials.provider === "google"
      ? AUTH_FEATURES.googleLogin && (credentials.source !== "register" || AUTH_FEATURES.registration)
      : contactEnabled(credentials.identifier.type);
    if (!enabled || (credentials.action && !AUTH_FEATURES.accountRestoration)) {
      return errorResponse(ERRORS.FEATURE_DISABLED);
    }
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
    const userId = await authenticateLogin(credentials);
    if (userId instanceof Response) return userId;

    // STEP 4: Preserve the restoration deadline for the session transaction.
    stage = "session_creation";
    const tokens = await issueSession(
      userId, installationId, credentials.platform_id, credentials.device_detail, credentials.restore_before,
    );
    if (!tokens) return sessionFailureResponse(!!credentials.action);
    stage = "response_creation";
    return buildLoginResponse(tokens, context);
  } catch {
    // STEP 5: Report the failed stage without exposing provider errors.
    logLoginError(stage, ERRORS.SYSTEM_LOGIN_UNAVAILABLE.code);
    return errorResponse(ERRORS.SYSTEM_LOGIN_UNAVAILABLE, { hideDetails: true });
  }
}
