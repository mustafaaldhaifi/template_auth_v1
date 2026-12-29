import type { IssuedCode } from "@musta/auth-types";
import { AUTH_FEATURES, contactEnabled } from "../../../../../shared/auth-features";
import { SERVER_CONFIG } from "../../../../lib/config/constants";
import { after, NextResponse, type NextRequest } from "next/server";
import { ERRORS } from "../../../../lib/auth/errors/codes";
import { errorResponse } from "../../../../lib/auth/errors/requests";
import { deliverRecoveryCode, recoveryCooldown, reserveRecovery } from "../../../../lib/auth/recovery/request-code";
import { readRequestContext } from "../../../../lib/auth/request/read-request-context";
import { verifyTurnstile } from "../../../../lib/auth/security/turnstile";
import { forgotPasswordSchema } from "./schema";

/**
 * Accept a password recovery request without disclosing account existence.
 * 1. Validate the device, origin, enabled recovery method and challenge.
 * 2. Apply the same cooldown to every identifier.
 * 3. Schedule private processing and return only public attempt metadata.
 */
export async function POST(request: NextRequest): Promise<Response> {
  try {
    // STEP 1: Check the recovery method before requesting a challenge.
    const context = await readRequestContext(request, forgotPasswordSchema, { allowNewInstallation: true });
    if (context instanceof Response) return context;
    if (!AUTH_FEATURES.forgotPassword || !contactEnabled(context.body.identifier.type)) {
      return errorResponse(ERRORS.FEATURE_DISABLED);
    }
    const { turnstile_token, ...input } = context.body;
    const failure = await verifyTurnstile(turnstile_token, "forgot-password");
    if (failure) return failure;

    // STEP 2: Enforce the cooldown before any account lookup.
    const attempt = await reserveRecovery(input.identifier.value);
    if (!attempt) {
      const response = errorResponse(ERRORS.RECOVERY_COOLDOWN);
      response.headers.set("Retry-After", String(recoveryCooldown));
      return response;
    }

    // STEP 3: Do not include the challenge token in the background job.
    const { installationId, browser, generated } = context;
    after(async () => {
      try {
        await deliverRecoveryCode(input, installationId, attempt);
      } catch {
        console.error("Password recovery processing failed");
      }
    });
    const response = NextResponse.json<IssuedCode<Date>>(browser ? attempt : { ...attempt, installation_id: installationId }, {
      status: 202, headers: { "Cache-Control": "no-store" },
    });
    if (browser && generated) {
      response.cookies.set("installation_id", installationId, {
        path: "/", httpOnly: true, sameSite: "lax", secure: request.nextUrl.protocol === "https:",
        maxAge: SERVER_CONFIG.cookies.installationMaxAgeSeconds,
      });
    }
    return response;
  } catch {
    return errorResponse(ERRORS.SYSTEM_INTERNAL_ERROR);
  }
}
