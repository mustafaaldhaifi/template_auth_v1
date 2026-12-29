import type { SuccessResponse } from "@musta/auth-types";
import { AUTH_FEATURES, contactEnabled } from "../../../../../shared/auth-features";
import type { NextRequest } from "next/server";
import { ERRORS } from "../../../../lib/auth/errors/codes";
import { errorResponse } from "../../../../lib/auth/errors/requests";
import { resetPassword } from "../../../../lib/auth/recovery/reset-password";
import { readRequestContext } from "../../../../lib/auth/request/read-request-context";
import { resetPasswordSchema } from "./schema";

/**
 * Reset a password without issuing a session.
 * 1. Validate the original installation, browser origin and enabled recovery method.
 * 2. Return one generic error for all invalid recovery attempts.
 * 3. Hide credentials and database diagnostics on unexpected failures.
 */
export async function POST(request: NextRequest): Promise<Response> {
  try {
    // STEP 1: Reject disabled recovery methods even for previously issued codes.
    const context = await readRequestContext(request, resetPasswordSchema);
    if (context instanceof Response) return context;
    if (!AUTH_FEATURES.forgotPassword || !contactEnabled(context.body.identifier.type)) {
      return errorResponse(ERRORS.FEATURE_DISABLED);
    }

    // STEP 2: Signal success only after the transaction commits.
    const changed = await resetPassword(context.body, context.installationId);
    if (!changed) return errorResponse(ERRORS.VERIFICATION_CODE_INVALID);
    return Response.json({ success: true } satisfies SuccessResponse, { headers: { "Cache-Control": "no-store" } });
  } catch {
    // STEP 3: Never log the reset body or SQL parameters.
    return errorResponse(ERRORS.SYSTEM_INTERNAL_ERROR);
  }
}
