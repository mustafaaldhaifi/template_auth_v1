import type { NextRequest } from "next/server";
import { readRequestContext } from "../../../../lib/auth/read-request-context";
import { verifyCodeSchema, verifySignupCode } from "../../../../lib/auth/verify-code";
import { ERRORS } from "../../../../lib/errors/codes";
import { errorResponse, validationError } from "../../../../lib/errors/requests";

const VERIFICATION_ERRORS = {
  DEVICE_REQUIRED: ERRORS.DEVICE_NOT_REGISTERED,
  INVALID_CODE: ERRORS.VERIFICATION_CODE_INVALID,
  EMAIL_REGISTERED: ERRORS.USER_ALREADY_REGISTERED,
} as const;

/**
 * Completes registration without returning account details or issuing a session.
 * 1. Validate the request and resolve the required installation ID.
 * 2. Translate the verification outcome into an HTTP response.
 * 3. Handle unexpected failures without exposing credentials.
 */
export async function POST(request: NextRequest): Promise<Response> {
  try {
    // STEP 1: Require an installation before validating the attempt.
    const context = await readRequestContext(request);
    if (context instanceof Response) return context;
    const { body, installationId } = context;
    const validation = verifyCodeSchema.safeParse(body);
    if (!validation.success) return validationError(validation.error);

    // STEP 2: A successful signup leaves login to the client.
    const result = await verifySignupCode(validation.data, installationId);
    if (result === "CREATED") return Response.json({ success: true }, { status: 201 });
    return errorResponse(VERIFICATION_ERRORS[result]);
  } catch (error) {
    // STEP 3: Database errors may contain private query parameters.
    console.error("Signup verification failed", error instanceof Error ? error.name : "UnknownError");
    return errorResponse(ERRORS.SYSTEM_INTERNAL_ERROR);
  }
}
