import { normalizeUsername } from "@mustafaaldhaifi/auth-config";
import type { IssuedCode } from "@mustafaaldhaifi/auth-types";
import { AUTH_FEATURES, contactEnabled, usernameOnly } from "../../features";
import { SERVER_CONFIG } from "../../lib/config/constants";
import type { NextRequest } from "next/server";
import { verifyTurnstile } from "../../lib/auth/security/turnstile";
import { readRequestContext } from "../../lib/auth/request/read-request-context";
import { processRegistration, type RegistrationResult } from "../../lib/auth/registration/signup";
import { randomUUID } from "node:crypto";
import { hashValue } from "../../lib/auth/crypto/cryptoms";
import { isUsernameConflict } from "../../lib/auth/database/users";
import { issueSession } from "../../lib/auth/sessions/session";
import { buildLoginResponse, sessionFailureResponse } from "../../lib/auth/login/login-response";
import { checkRateLimit, requestIp } from "../../lib/security/rate-limiter";
import { registerSchema } from "./schema";
import { ERRORS } from "../../lib/auth/errors/codes";
import { errorResponse } from "../../lib/auth/errors/requests";

const REGISTRATION_ERRORS = {
  USERNAME_TAKEN: ERRORS.USERNAME_TAKEN,
  EMAIL_REGISTERED: ERRORS.USER_EMAIL_REGISTERED,
  PHONE_REGISTERED: ERRORS.USER_PHONE_REGISTERED,
  CODE_NOT_FOUND: ERRORS.VERIFICATION_CODE_NOT_FOUND,
  PHONE_UNAVAILABLE: ERRORS.VERIFICATION_PHONE_UNAVAILABLE,
  DELIVERY_FAILED: ERRORS.VERIFICATION_DELIVERY_FAILED,
} as const;

function registrationResponse(result: RegistrationResult, installationId: string, isBrowser: boolean) {
  if (!result.success) {
    return errorResponse(REGISTRATION_ERRORS[result.error]);
  }
  const code = { code_identifier: result.code_identifier, expire_at: result.expire_at };
  const payload: IssuedCode<Date> = isBrowser ? code : { installation_id: installationId, ...code };
  return Response.json(payload);
}

/**
 * Starts registration and translates the outcome into an HTTP response.
 * 1. Validate the installation, signup fields, username policy and enabled contact.
 * 2. Rate-limit direct signup and require Turnstile for both flows.
 * 3. Issue a session for username-only signup or start contact verification.
 * 4. Report unexpected failures without exposing request or database details.
 */
export async function POST(request: NextRequest): Promise<Response> {
  try {
    // STEP 1: Allow new installations only for valid, enabled signup requests.
    const context = await readRequestContext(request, registerSchema, { allowNewInstallation: true });
    if (context instanceof Response) return context;
    const { body, installationId, generated } = context;
    const { identifier, turnstile_token, ...signup } = body;
    if (!AUTH_FEATURES.registration || (identifier ? !contactEnabled(identifier.type) : !usernameOnly)) {
      return errorResponse(ERRORS.FEATURE_DISABLED);
    }
    if (signup.username !== undefined && !AUTH_FEATURES.usernameLogin) return errorResponse(ERRORS.FEATURE_DISABLED);
    if (!signup.username && (AUTH_FEATURES.usernameRequired || usernameOnly)) return errorResponse(ERRORS.USERNAME_REQUIRED);
    if (signup.username !== undefined) {
      const username = normalizeUsername(signup.username);
      if (!username) return errorResponse(ERRORS.USERNAME_INVALID);
      signup.username = username;
    }

    // STEP 2: Client-supplied flags cannot enable the direct path.
    if (!identifier) {
      if (signup.code_identifier) return errorResponse(ERRORS.VALIDATION_FAILED);
      const limit = await checkRateLimit("register", { ip: requestIp(request.headers), device: installationId });
      if (limit) return limit;
    }
    const failure = await verifyTurnstile(turnstile_token, "register");
    if (failure) return failure;

    // STEP 3: Only the server-selected username flow may bypass contact verification.
    if (!identifier) {
      if (!signup.username) return errorResponse(ERRORS.USERNAME_REQUIRED);
      const tokens = await issueSession(randomUUID(), installationId, signup.platform_id, signup.device_detail, undefined, {
        username: signup.username, firstName: signup.first_name, lastName: signup.last_name,
        passwordHash: await hashValue(signup.password),
      });
      return tokens ? buildLoginResponse(tokens, context) : sessionFailureResponse(false);
    }
    const result = await processRegistration({ ...signup, identifier }, installationId);
    const isBrowser = context.browser;
    const response = registrationResponse(result, installationId, isBrowser);
    if (isBrowser && generated) {
      const secure = request.nextUrl.protocol === "https:" ? "; Secure" : "";
      response.headers.append(
        "Set-Cookie",
        `installation_id=${installationId}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SERVER_CONFIG.cookies.installationMaxAgeSeconds}${secure}`,
      );
    }
    return response;
  } catch (error) {
    // STEP 4: Exception messages can include query arguments or personal data.
    if (isUsernameConflict(error)) return errorResponse(ERRORS.USERNAME_TAKEN);
    console.error("Registration failed", error instanceof Error ? error.name : "UnknownError");
    return errorResponse(ERRORS.SYSTEM_INTERNAL_ERROR);
  }
}
