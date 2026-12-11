import type { NextRequest } from "next/server";
import { checkJWT } from "../../../../lib/jwt/jwtms";

/**
 * Reads the bearer JWT and installation details from a profile request.
 * 1. Require the Authorization bearer header.
 * 2. Require platform_id to be 1, 2, or 3.
 * 3. Read installation_id from the cookie for 3, or the body for 1 and 2.
 * 4. Verify the JWT before responding.
 */
export async function POST(request: NextRequest): Promise<Response> {
  // STEP 1: Require the bearer token header.
  const authorization = request.headers.get("authorization");
  const bearer = /^Bearer (\S+)$/i.exec(authorization ?? "");
  if (!bearer) {
    return Response.json({ error: "Bearer JWT required" }, { status: 401 });
  }

  // STEP 2: Read and validate the numeric platform_id.
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const platform_id =
    body !== null && typeof body === "object" && "platform_id" in body
      ? body.platform_id
      : undefined;
  if (platform_id !== 1 && platform_id !== 2 && platform_id !== 3) {
    return Response.json({ error: "platform_id must be 1, 2, or 3" }, { status: 400 });
  }

  // STEP 3: Select the installation ID source for the platform.
  const installation_id = platform_id === 3
    ? request.cookies.get("installation_id")?.value
    : body !== null && typeof body === "object" && "installation_id" in body
      ? body.installation_id
      : undefined;
  if (typeof installation_id !== "string" || installation_id.trim() === "") {
    return Response.json({ error: "installation_id is required" }, { status: 400 });
  }

  // STEP 4: Reject tokens with an invalid signature, lifetime, or installation ID.
  const result = await checkJWT(bearer[1], installation_id);
  if (result.error !== null) {
    const message = result.error === "expired"
      ? "JWT has expired"
      : result.error === "installation_mismatch"
        ? "JWT installation_id does not match"
        : "Invalid JWT";
    return Response.json({ error: message }, { status: 401 });
  }

  return Response.json({ user_id: result.user_id });
}
