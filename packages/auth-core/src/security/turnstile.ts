import { ERRORS } from "../errors/codes";
import { errorResponse } from "../errors/requests";

export type ChallengeAction = "register" | "resend-code" | "login" | "forgot-password";

type TurnstileOptions = { secret?: string; origin?: string; verificationUrl: string; timeoutMs: number };

/**
 * Validate a single-use challenge before processing the protected action.
 * 1. Reject missing tokens and report incomplete server configuration safely.
 * 2. Submit the token directly to Cloudflare under a deadline and report transport failures.
 * 3. Bind successful results to the configured site and expected action.
 */
export async function verifyTurnstile(
  token: string | undefined,
  action: ChallengeAction,
  { secret, origin, verificationUrl, timeoutMs }: TurnstileOptions,
) {
  // STEP 1: Require a token and valid configuration before contacting Cloudflare.
  if (!token) return errorResponse(ERRORS.TURNSTILE_REQUIRED);
  if (!secret || !origin) {
    // NOTE: Never log the challenge token or the server secret.
    console.error("turnstile_unavailable", { reason: "configuration", hasSecret: !!secret, hasOrigin: !!origin });
    return errorResponse(ERRORS.TURNSTILE_UNAVAILABLE);
  }

  try {
    // STEP 2: Never log credentials or forward the user's form data.
    const response = await fetch(verificationUrl, {
      method: "POST",
      body: new URLSearchParams({ secret, response: token }),
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
    if (!response.ok) {
      console.error("turnstile_unavailable", { reason: "siteverify_status", status: response.status });
      return errorResponse(ERRORS.TURNSTILE_UNAVAILABLE);
    }
    const result = await response.json();

    // STEP 3: The development web client also calls the deployed API through Metro.
    const host = new URL(origin).hostname;
    if (result?.success !== true || result.action !== action ||
        (result.hostname !== host && result.hostname !== "localhost")) {
      return errorResponse(ERRORS.TURNSTILE_INVALID);
    }
  } catch (error) {
    console.error("turnstile_unavailable", {
      reason: "siteverify_request",
      errorName: error instanceof Error ? error.name : "unknown",
    });
    return errorResponse(ERRORS.TURNSTILE_UNAVAILABLE);
  }
}
