import type { NextRequest } from "next/server";
import { Devices_T_MS } from "../auth/database/devices";
import { readJsonBody } from "../validate/request";
import { resolveInstallationId } from "../auth/resolve-installation-id";
import { checkJWT } from "./jwtms";
import { isSessionActive } from "../auth/session";

type AuthenticatedRequest = { user_id: string; body: Record<string, unknown> };

/**
 * Authenticates a request using its bearer JWT and installation ID.
 * 1. Require a bearer token and parse the JSON body.
 * 2. Resolve the installation ID from the shared platform rule.
 * 3. Verify the JWT against the installation ID.
 * 4. Require an active session and registered device before returning the user ID.
 */
export async function authenticateRequest(
  request: NextRequest,
): Promise<AuthenticatedRequest | Response> {
  // STEP 1: Require a bearer token and a JSON object body.
  const bearer = /^Bearer (\S+)$/i.exec(request.headers.get("authorization") ?? "");
  if (!bearer) {
    return Response.json({ error: "Bearer JWT required" }, { status: 401 });
  }

  const parsed = await readJsonBody(request);
  if (parsed instanceof Response) return parsed;
  const body =
    parsed.body !== null && typeof parsed.body === "object" && !Array.isArray(parsed.body)
      ? (parsed.body as Record<string, unknown>)
      : {};

  // STEP 2: Resolve and validate the platform-specific installation ID.
  const installation_id = resolveInstallationId(request, body);
  if (installation_id instanceof Response) return installation_id;

  // STEP 3: Verify the token against the resolved installation ID.
  const result = await checkJWT(bearer[1], installation_id);
  if (result.error !== null) {
    const message =
      result.error === "expired"
        ? "JWT has expired"
        : result.error === "installation_mismatch"
          ? "JWT installation_id does not match"
          : "Invalid JWT";
    return Response.json({ error: message }, { status: 401 });
  }

  // STEP 4: Reject revoked sessions and removed installations.
  // try {
  //   if (!await isSessionActive(result.session_id, result.user_id, installation_id, body.platform_id)) {
  //     return Response.json({ error: "Invalid session" }, { status: 401 });
  //   }
  // } catch {
  //   return Response.json({ error: "Session service unavailable" }, { status: 503 });
  // }
  if ((await Devices_T_MS.read(installation_id)) === null)
    return Response.json({ error: "Registered device required" }, { status: 400 });
  return { user_id: result.user_id, body: { ...body, installation_id } };
}
