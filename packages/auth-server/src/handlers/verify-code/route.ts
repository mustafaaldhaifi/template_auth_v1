import type { SuccessResponse } from "@mustafaaldhaifi/auth-types";
import { AUTH_FEATURES, contactEnabled } from "../../features";
import type { NextRequest } from "next/server";
import { readRequestContext } from "../../lib/auth/request/read-request-context";
import { verifySignupCode } from "../../lib/auth/registration/signup";
import { verifyCodeSchema } from "./schema";
import { ERRORS } from "../../lib/auth/errors/codes";
import { errorResponse } from "../../lib/auth/errors/requests";

const VERIFICATION_ERRORS = {
  USERNAME_TAKEN: ERRORS.USERNAME_TAKEN,
  USERNAME_REQUIRED: ERRORS.USERNAME_REQUIRED,
  USERNAME_INVALID: ERRORS.USERNAME_INVALID,
  DEVICE_REQUIRED: ERRORS.DEVICE_NOT_REGISTERED,
  INVALID_CODE: ERRORS.VERIFICATION_CODE_INVALID,
  PHONE_REGISTERED: ERRORS.USER_PHONE_REGISTERED,
  EMAIL_REGISTERED: ERRORS.USER_ALREADY_REGISTERED,
} as const;

/**
 * Completes registration without returning account details or issuing a session.
 * 1. Require a valid installation and an enabled registration method.
 * 2. Translate the verification outcome into an HTTP response.
 * 3. Handle unexpected failures without exposing credentials.
 */
export async function POST(request: NextRequest): Promise<Response> {
  try {
    // STEP 1: Reject disabled methods before verifying a pending signup.
    const context = await readRequestContext(request, verifyCodeSchema);
    if (context instanceof Response) return context;
    if (!AUTH_FEATURES.registration || !contactEnabled(context.body.identifier.type)) {
      return errorResponse(ERRORS.FEATURE_DISABLED);
    }
    const { body, installationId } = context;

    // STEP 2: A successful signup leaves login to the client.
    const result = await verifySignupCode(body, installationId);
    if (result === "CREATED") return Response.json({ success: true } satisfies SuccessResponse, { status: 201 });
    return errorResponse(VERIFICATION_ERRORS[result]);
  } catch (error) {
    // STEP 3: Database errors may contain private query parameters.
    console.error("Signup verification failed", error instanceof Error ? error.name : "UnknownError");
    return errorResponse(ERRORS.SYSTEM_INTERNAL_ERROR);
  }
}
