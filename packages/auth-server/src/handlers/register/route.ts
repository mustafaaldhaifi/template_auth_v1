import { normalizeUsername } from "@mustafaaldhaifi/auth-config";
import type { IssuedCode } from "@mustafaaldhaifi/auth-types";
import { AUTH_FEATURES, contactEnabled } from "../../features";
import { SERVER_CONFIG } from "../../lib/config/constants";
import type { NextRequest } from "next/server";
import { verifyTurnstile } from "../../lib/auth/security/turnstile";
import { readRequestContext } from "../../lib/auth/request/read-request-context";
import { processRegistration, type RegistrationResult } from "../../lib/auth/registration/signup";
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
 * 2. Verify Turnstile before processing the signup.
 * 3. Map the result to HTTP and set a new browser installation cookie when needed.
 * 4. Report unexpected failures without exposing request or database details.
 */
export async function POST(request: NextRequest): Promise<Response> {
  try {
    // STEP 1: Allow new installations only for valid, enabled signup requests.
    const context = await readRequestContext(request, registerSchema, { allowNewInstallation: true });
    if (context instanceof Response) return context;
    if (!AUTH_FEATURES.registration || !contactEnabled(context.body.identifier.type)) {
      return errorResponse(ERRORS.FEATURE_DISABLED);
    }
    const { body, installationId, generated } = context;
    if (body.username !== undefined && !AUTH_FEATURES.usernameLogin) return errorResponse(ERRORS.FEATURE_DISABLED);
    if (!body.username && AUTH_FEATURES.usernameRequired) return errorResponse(ERRORS.USERNAME_REQUIRED);
    if (body.username !== undefined) {
      const username = normalizeUsername(body.username);
      if (!username) return errorResponse(ERRORS.USERNAME_INVALID);
      body.username = username;
    }

    // STEP 2: Keep the challenge token out of signup storage.
    const { turnstile_token, ...signup } = body;
    const failure = await verifyTurnstile(turnstile_token, "register");
    if (failure) return failure;
    const result = await processRegistration(signup, installationId);

    // STEP 3: Keep browser installation IDs out of the JSON response.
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
    console.error("Registration failed", error instanceof Error ? error.name : "UnknownError");
    return errorResponse(ERRORS.SYSTEM_INTERNAL_ERROR);
  }
}
