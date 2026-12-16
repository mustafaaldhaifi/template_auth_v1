import type { NextRequest } from "next/server";
import { resolveInstallationId } from "../../../../lib/auth/resolve-installation-id";
import { verifyCodeSchema, verifySignupCode } from "../../../../lib/auth/verify-code";
import { readJsonBody } from "../../../../lib/validate/request";
import { error_input } from "../../../../lib/errors/requests";

const ERRORS = {
  DEVICE_REQUIRED: { status: 400, error: "Registered device required" },
  INVALID_CODE: { status: 400, error: "Invalid or expired verification code" },
  EMAIL_REGISTERED: { status: 409, error: "Account already registered" },
};

/**
 * Completes registration without returning account details or issuing a session.
 * 1. Validate the request and resolve the required installation ID.
 * 2. Translate the verification outcome into an HTTP response.
 * 3. Handle unexpected failures without exposing credentials.
 */
export async function POST(request: NextRequest): Promise<Response> {
  try {
    // STEP 1: Read the installation ID from the same source used by registration.
    const parsed = await readJsonBody(request);
    if (parsed instanceof Response) return parsed;
    const { body } = parsed;
    if (!body || typeof body !== "object" || Array.isArray(body)) return error_input("JSON body is invalid");
    const installationId = resolveInstallationId(request, { ...body });
    if (installationId instanceof Response) return installationId;
    const validation = verifyCodeSchema.safeParse(body);
    if (!validation.success) {
      const field = validation.error.issues[0]?.path.join(".") || "JSON body";
      return error_input(`${field} is invalid`);
    }

    // STEP 2: A successful signup leaves login to the client.
    const result = await verifySignupCode(validation.data, installationId);
    if (result === "CREATED") return Response.json({ success: true }, { status: 201 });
    const { status, error } = ERRORS[result];
    return Response.json({ error }, { status });
  } catch (error) {
    // STEP 3: Database errors may contain private query parameters.
    console.error("Signup verification failed", error instanceof Error ? error.name : "UnknownError");
    return Response.json({ error: "Internal server error" }, { status: 500 });
  }
}
