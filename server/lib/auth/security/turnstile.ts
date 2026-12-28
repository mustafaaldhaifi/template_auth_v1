import { SERVER_CONFIG } from "../../config/constants";
import { z } from "zod";
import { ERRORS } from "../errors/codes";
import { errorResponse } from "../errors/requests";
import { getWebOrigin } from "./browser-origin";

export const turnstileToken = z.string().trim().min(1).max(SERVER_CONFIG.turnstile.tokenMaxLength).optional();

/**
 * Validate a single-use challenge before processing the protected action.
 * 1. Reject missing tokens and incomplete server configuration.
 * 2. Submit the token directly to Cloudflare under a deadline.
 * 3. Bind successful results to the configured site and expected action.
 */
export async function verifyTurnstile(
  token: string | undefined,
  action: "register" | "resend-code" | "login" | "forgot-password",
) {
  // STEP 1: Require a token and valid configuration before contacting Cloudflare.
  if (!token) return errorResponse(ERRORS.TURNSTILE_REQUIRED);
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  const origin = getWebOrigin();
  if (!secret || !origin) return errorResponse(ERRORS.TURNSTILE_UNAVAILABLE);

  try {
    // STEP 2: Never log credentials or forward the user's form data.
    const response = await fetch(SERVER_CONFIG.turnstile.verificationUrl, {
      method: "POST",
      body: new URLSearchParams({ secret, response: token }),
      signal: AbortSignal.timeout(SERVER_CONFIG.turnstile.timeoutMs),
      cache: "no-store",
    });
    if (!response.ok) return errorResponse(ERRORS.TURNSTILE_UNAVAILABLE);
    const result = await response.json();

    // STEP 3: The development web client also calls the deployed API through Metro.
    const host = new URL(origin).hostname;
    if (result?.success !== true || result.action !== action ||
        (result.hostname !== host && result.hostname !== "localhost")) {
      return errorResponse(ERRORS.TURNSTILE_INVALID);
    }
  } catch {
    return errorResponse(ERRORS.TURNSTILE_UNAVAILABLE);
  }
}
