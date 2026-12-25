import { z } from "zod";
import { ERRORS } from "../errors/codes";
import { errorResponse } from "../errors/requests";

export const turnstileToken = z.string().trim().min(1).max(2048).optional();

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
  // STEP 1: Reject missing tokens before contacting Cloudflare.
  if (!token) return errorResponse(ERRORS.TURNSTILE_REQUIRED);
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) return errorResponse(ERRORS.TURNSTILE_UNAVAILABLE);

  try {
    // STEP 2: Never log credentials or forward the user's form data.
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: new URLSearchParams({ secret, response: token }),
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    if (!response.ok) return errorResponse(ERRORS.TURNSTILE_UNAVAILABLE);
    const result = await response.json();

    // STEP 3: The development web client also calls the deployed API through Metro.
    const host = new URL(process.env.WEB_ORIGIN || "https://template-auth-web.vercel.app").hostname;
    if (result?.success !== true || result.action !== action ||
        (result.hostname !== host && result.hostname !== "localhost")) {
      return errorResponse(ERRORS.TURNSTILE_INVALID);
    }
  } catch {
    return errorResponse(ERRORS.TURNSTILE_UNAVAILABLE);
  }
}
