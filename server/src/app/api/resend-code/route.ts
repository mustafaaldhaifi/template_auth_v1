import type { CodeResponse } from "@musta/auth-types";
import { AUTH_FEATURES, contactEnabled } from "../../../../../shared/auth-features";
import type { NextRequest } from "next/server";
import { verifyTurnstile } from "../../../../lib/auth/security/turnstile";
import { resendSignupCode } from "../../../../lib/auth/registration/resend-code";
import { readRequestContext } from "../../../../lib/auth/request/read-request-context";
import { resendCodeSchema } from "./schema";
import { ERRORS } from "../../../../lib/auth/errors/codes";
import { errorResponse } from "../../../../lib/auth/errors/requests";

const RESEND_ERRORS = {
  DEVICE_REQUIRED: ERRORS.DEVICE_NOT_REGISTERED,
  INVALID_ATTEMPT: ERRORS.VERIFICATION_ATTEMPT_INVALID,
  PHONE_REGISTERED: ERRORS.USER_PHONE_REGISTERED,
  EMAIL_REGISTERED: ERRORS.USER_ALREADY_REGISTERED,
  PHONE_UNAVAILABLE: ERRORS.VERIFICATION_PHONE_UNAVAILABLE,
  DELIVERY_FAILED: ERRORS.VERIFICATION_DELIVERY_FAILED,
} as const;

/**
 * Requests a replacement code for an existing signup.
 * 1. Require a valid installation and an enabled registration method.
 * 2. Verify Turnstile before requesting a replacement code.
 * 3. Handle unexpected failures without exposing private data.
 */
export async function POST(request: NextRequest): Promise<Response> {
  try {
    // STEP 1: Reject disabled methods before resending a signup code.
    const context = await readRequestContext(request, resendCodeSchema);
    if (context instanceof Response) return context;
    if (!AUTH_FEATURES.registration || !contactEnabled(context.body.identifier.type)) {
      return errorResponse(ERRORS.FEATURE_DISABLED);
    }
    const { body, installationId } = context;

    // STEP 2: Never send a replacement code without a new challenge.
    const { turnstile_token, ...attempt } = body;
    const failure = await verifyTurnstile(turnstile_token, "resend-code");
    if (failure) return failure;
    const result = await resendSignupCode(attempt, installationId);
    if (!result.success) {
      return errorResponse(RESEND_ERRORS[result.error]);
    }
    return Response.json({ code_identifier: result.code_identifier, expire_at: result.expire_at } satisfies CodeResponse<Date>);
  } catch (error) {
    // STEP 3: Omit provider and database messages that may contain private data.
    console.error("Signup resend failed", error instanceof Error ? error.name : "UnknownError");
    return errorResponse(ERRORS.SYSTEM_INTERNAL_ERROR);
  }
}
