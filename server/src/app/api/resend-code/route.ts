import type { NextRequest } from "next/server";
import { resendSignupCode } from "../../../../lib/auth/resend-code";
import { resolveInstallationId } from "../../../../lib/auth/resolve-installation-id";
import { signupAttemptSchema } from "../../../../lib/auth/signup";
import { ERRORS } from "../../../../lib/errors/codes";
import { errorResponse, validationError } from "../../../../lib/errors/requests";
import { readJsonBody } from "../../../../lib/validate/request";

const RESEND_ERRORS = {
  DEVICE_REQUIRED: ERRORS.DEVICE_NOT_REGISTERED,
  INVALID_ATTEMPT: ERRORS.VERIFICATION_ATTEMPT_INVALID,
  EMAIL_REGISTERED: ERRORS.USER_ALREADY_REGISTERED,
  PHONE_UNAVAILABLE: ERRORS.VERIFICATION_PHONE_UNAVAILABLE,
  DELIVERY_FAILED: ERRORS.VERIFICATION_DELIVERY_FAILED,
} as const;

/**
 * Requests a replacement code for an existing signup.
 * 1. Validate the request and resolve the required installation ID.
 * 2. Return the existing attempt ID and new expiry or a delivery error.
 * 3. Handle unexpected failures without exposing private data.
 */
export async function POST(request: NextRequest): Promise<Response> {
  try {
    // STEP 1: Use the browser cookie or the native app's installation ID.
    const parsed = await readJsonBody(request);
    if (parsed instanceof Response) return parsed;
    const { body } = parsed;
    if (!body || typeof body !== "object" || Array.isArray(body)) return errorResponse(ERRORS.VALIDATION_INVALID_JSON);
    const installation = resolveInstallationId(request, { ...body });
    if (installation instanceof Response) return installation;
    const validation = signupAttemptSchema.safeParse(body);
    if (!validation.success) return validationError(validation.error);

    // STEP 2: Keep the response limited to public attempt metadata.
    const result = await resendSignupCode(validation.data, installation.installationId);
    if (!result.success) {
      return errorResponse(RESEND_ERRORS[result.error]);
    }
    return Response.json({ code_identifier: result.code_identifier, expire_at: result.expire_at });
  } catch (error) {
    // STEP 3: Omit provider and database messages that may contain private data.
    console.error("Signup resend failed", error instanceof Error ? error.name : "UnknownError");
    return errorResponse(ERRORS.SYSTEM_INTERNAL_ERROR);
  }
}
