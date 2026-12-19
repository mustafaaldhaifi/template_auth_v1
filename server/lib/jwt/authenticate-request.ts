import type { NextRequest } from "next/server";
import { Devices_T_MS } from "../auth/database/devices";
import { readJsonBody } from "../validate/request";
import { resolveInstallationId } from "../auth/resolve-installation-id";
import { checkJWT } from "./jwtms";
import { ERRORS } from "../errors/codes";
import { errorResponse } from "../errors/requests";
// import { isSessionActive } from "../auth/session";

type AuthenticatedRequest = { user_id: string; body: Record<string, unknown> };

/**
 * Authenticates a request using its bearer JWT and installation ID.
 * 1. Require a bearer token and parse the JSON body.
 * 2. Resolve the installation ID from the shared platform rule.
 * 3. Verify the JWT against the installation ID.
 * 4. Require a registered device and handle database failures.
 */
export async function authenticateRequest(
  request: NextRequest,
): Promise<AuthenticatedRequest | Response> {
  // STEP 1: Require a bearer token and a JSON object body.
  const bearer = /^Bearer (\S+)$/i.exec(request.headers.get("authorization") ?? "");
  if (!bearer) {
    return errorResponse(ERRORS.AUTH_TOKEN_REQUIRED);
  }

  const parsed = await readJsonBody(request);
  if (parsed instanceof Response) return parsed;
  const body =
    parsed.body !== null && typeof parsed.body === "object" && !Array.isArray(parsed.body)
      ? (parsed.body as Record<string, unknown>)
      : {};

  // STEP 2: Resolve and validate the platform-specific installation ID.
  const installation = resolveInstallationId(request, body);
  if (installation instanceof Response) return installation;
  const { installationId: installation_id } = installation;

  // STEP 3: Verify the token against the resolved installation ID.
  const result = await checkJWT(bearer[1], installation_id);
  if (result.error !== null) {
    if (result.error === "expired") return errorResponse(ERRORS.AUTH_TOKEN_EXPIRED);
    if (result.error === "installation_mismatch") return errorResponse(ERRORS.AUTH_TOKEN_DEVICE_MISMATCH);
    return errorResponse(ERRORS.AUTH_TOKEN_INVALID);
  }

  // STEP 4: Require the device before returning the authenticated identity.
  // try {
  //   if (!await isSessionActive(result.session_id, result.user_id, installation_id, body.platform_id)) {
  //     return errorResponse(ERRORS.AUTH_SESSION_INVALID);
  //   }
  // } catch {
  //   return errorResponse(ERRORS.SYSTEM_SESSION_UNAVAILABLE);
  // }
  try {
    if ((await Devices_T_MS.read(installation_id)) === null) return errorResponse(ERRORS.DEVICE_NOT_REGISTERED);
  } catch {
    return errorResponse(ERRORS.SYSTEM_INTERNAL_ERROR);
  }
  return { user_id: result.user_id, body: { ...body, installation_id } };
}
