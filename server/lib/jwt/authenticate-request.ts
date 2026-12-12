import type { NextRequest } from "next/server";
import { checkJWT } from "./jwtms";

type AuthenticatedRequest = {
  user_id: string;
  body: Record<string, unknown>;
};

/**
 * Authenticates a request using its bearer JWT and installation ID.
 * 1. Require a bearer token and parse the JSON body.
 * 2. Validate the platform and locate its installation ID.
 * 3. Check the JWT and return the user ID with the parsed body.
 */
export async function authenticateRequest(
  request: NextRequest,
): Promise<AuthenticatedRequest | Response> {
  // STEP 1: Require a bearer token and a JSON object body.
  const bearer = /^Bearer (\S+)$/i.exec(request.headers.get("authorization") ?? "");
  if (!bearer) {
    return Response.json({ error: "Bearer JWT required" }, { status: 401 });
  }

  let parsed: unknown;
  try {
    parsed = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const body = parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)
    ? parsed as Record<string, unknown>
    : {};

  // STEP 2: Validate the platform and select the installation ID source.
  const platform_id = body.platform_id;
  if (platform_id !== 1 && platform_id !== 2 && platform_id !== 3) {
    return Response.json({ error: "platform_id must be 1, 2, or 3" }, { status: 400 });
  }
  const installation_id = platform_id === 3
    ? request.cookies.get("installation_id")?.value
    : body.installation_id;
  if (typeof installation_id !== "string" || installation_id.trim() === "") {
    return Response.json({ error: "installation_id is required" }, { status: 400 });
  }

  // STEP 3: Verify the token and preserve the parsed body for the route.
  const result = await checkJWT(bearer[1], installation_id);
  if (result.error !== null) {
    const message = result.error === "expired"
      ? "JWT has expired"
      : result.error === "installation_mismatch"
        ? "JWT installation_id does not match"
        : "Invalid JWT";
    return Response.json({ error: message }, { status: 401 });
  }
  return { user_id: result.user_id, body };
}
