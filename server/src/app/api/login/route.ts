import type { NextRequest } from "next/server";
import { loginSchema, type LoginInput } from "./schema";
import { authenticateLogin } from "../../../../lib/auth/login/login-service";
import { buildLoginResponse, sessionFailureResponse } from "../../../../lib/auth/login/login-response";
import { verifyTurnstile } from "../../../../lib/auth/security/turnstile";
import { readRequestContext } from "../../../../lib/auth/request/read-request-context";
import { issueSession } from "../../../../lib/auth/sessions/session";
import { ERRORS } from "../../../../lib/auth/errors/codes";
import { errorResponse } from "../../../../lib/auth/errors/requests";
import { logServerError } from "../../../../lib/auth/errors/server-log";
import { checkRateLimit, requestIp } from "../../../../lib/security/rate-limiter";

function credentialsToRedact(credentials: LoginInput) {
  return credentials.provider === "google"
    ? [credentials.id_token, credentials.link_password ?? ""]
    : [credentials.identifier.value, credentials.password];
}

/**
 * Start a password or Google session, returning early on each failed check.
 * 1. Limit requests by IP before parsing the body.
 * 2. Validate the request and limit known installations.
 * 3. Verify the challenge before authenticating and checking account state.
 * 4. Issue a session and build the platform response.
 * 5. Sanitize unexpected failures and return a generic error.
 */
export async function POST(request: NextRequest): Promise<Response> {
  let stage = "login_ip_limit";
  const privateValues: string[] = [];
  try {
    // STEP 1: Count malformed submissions against the IP limit too.
    const ip = requestIp(request.headers);
    privateValues.push(ip);
    const ipLimit = await checkRateLimit("login", { ip });
    if (ipLimit) return ipLimit;

    // STEP 2: New installations have no retained ID until login succeeds.
    stage = "request_validation";
    const context = await readRequestContext(request, loginSchema, { allowNewInstallation: true });
    if (context instanceof Response) return context;
    const { body: credentials, installationId, generated } = context;
    privateValues.push(installationId, ...credentialsToRedact(credentials));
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
    const userId = await authenticateLogin(credentials, privateValues);
    if (userId instanceof Response) return userId;

    // STEP 4: Preserve the restoration deadline for the session transaction.
    stage = "session_creation";
    const tokens = await issueSession(
      userId, installationId, credentials.platform_id, credentials.device_detail, credentials.restore_before,
    );
    if (!tokens) return sessionFailureResponse(!!credentials.action);
    privateValues.push(tokens.accessToken, tokens.refreshToken);
    stage = "response_creation";
    return buildLoginResponse(tokens, context);
  } catch (error) {
    // STEP 5: Never log credentials, tokens, or database parameters.
    logServerError("Login unavailable", error, stage, privateValues);
    return errorResponse(ERRORS.SYSTEM_LOGIN_UNAVAILABLE, { hideDetails: true });
  }
}
