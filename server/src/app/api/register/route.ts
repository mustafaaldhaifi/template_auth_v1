import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { resolveInstallationId } from "../../../../lib/auth/resolve-installation-id";
import { processRegistration, registerSchema, type RegistrationResult } from "../../../../lib/auth/signup";
import { ERRORS } from "../../../../lib/errors/codes";
import { errorResponse, validationError } from "../../../../lib/errors/requests";
import { readJsonBody } from "../../../../lib/validate/request";

const REGISTRATION_ERRORS = {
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
  return Response.json(isBrowser ? code : { installation_id: installationId, ...code });
}

/**
 * Starts registration and translates the outcome into an HTTP response.
 * 1. Reject malformed JSON, invalid installation IDs, and invalid signup fields.
 * 2. Supply a missing installation ID and process the validated signup.
 * 3. Map the result to HTTP and set a new browser installation cookie when needed.
 * 4. Report unexpected failures without exposing request or database details.
 */
export async function POST(request: NextRequest): Promise<Response> {
  try {
    // STEP 1: Require an object before reading platform-specific fields.
    const parsed = await readJsonBody(request);
    if (parsed instanceof Response) return parsed;
    const { body } = parsed;
    if (!body || typeof body !== "object" || Array.isArray(body)) return errorResponse(ERRORS.VALIDATION_INVALID_JSON);

    const selectedId = resolveInstallationId(request, { ...body }, true);
    if (selectedId instanceof Response) return selectedId;
    const validation = registerSchema.safeParse(body);
    if (!validation.success) return validationError(validation.error);

    // STEP 2: Use only the installation ID selected for this platform.
    const installationId = selectedId ?? randomUUID();
    const result = await processRegistration(validation.data, installationId);

    // STEP 3: Keep browser installation IDs out of the JSON response.
    const isBrowser = validation.data.platform_id === 3;
    const response = registrationResponse(result, installationId, isBrowser);
    if (isBrowser && selectedId === undefined) {
      const secure = request.nextUrl.protocol === "https:" ? "; Secure" : "";
      response.headers.append(
        "Set-Cookie",
        `installation_id=${installationId}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000${secure}`,
      );
    }
    return response;
  } catch (error) {
    // STEP 4: Exception messages can include query arguments or personal data.
    console.error("Registration failed", error instanceof Error ? error.name : "UnknownError");
    return errorResponse(ERRORS.SYSTEM_INTERNAL_ERROR);
  }
}
