import type { NextRequest } from "next/server";
import { resendSignupCode } from "../../../../lib/auth/resend-code";
import { resolveInstallationId } from "../../../../lib/auth/resolve-installation-id";
import { signupAttemptSchema } from "../../../../lib/auth/signup";
import { error_input as errorInput } from "../../../../lib/errors/requests";
import { readJsonBody } from "../../../../lib/validate/request";

const ERRORS = {
  DEVICE_REQUIRED: { status: 400, error: "Registered device required" },
  INVALID_ATTEMPT: { status: 400, error: "Invalid registration attempt" },
  EMAIL_REGISTERED: { status: 409, error: "Account already registered" },
  PHONE_UNAVAILABLE: { status: 501, error: "Phone verification is not available yet" },
  DELIVERY_FAILED: { status: 503, error: "Could not send verification code" },
};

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
    if (!body || typeof body !== "object" || Array.isArray(body)) return errorInput("JSON body is invalid");
    const installationId = resolveInstallationId(request, { ...body });
    if (installationId instanceof Response) return installationId;
    const validation = signupAttemptSchema.safeParse(body);
    if (!validation.success) {
      const field = validation.error.issues[0]?.path.join(".") || "JSON body";
      return errorInput(`${field} is invalid`);
    }

    // STEP 2: Keep the response limited to public attempt metadata.
    const result = await resendSignupCode(validation.data, installationId);
    if (!result.success) {
      const { status, error } = ERRORS[result.error];
      return Response.json({ error }, { status });
    }
    return Response.json({ code_identifier: result.code_identifier, expire_at: result.expire_at });
  } catch (error) {
    // STEP 3: Omit provider and database messages that may contain private data.
    console.error("Signup resend failed", error instanceof Error ? error.name : "UnknownError");
    return Response.json({ error: "Internal server error" }, { status: 500 });
  }
}
