import type { NextRequest } from "next/server";

const UUID_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * Resolves a request's installation ID from the required platform source.
 * 1. Require a supported platform ID.
 * 2. Read the browser cookie or body field and validate its UUID.
 */
export function resolveInstallationId(request: NextRequest, body: Record<string, unknown>): string | Response {
  // STEP 1: Reject unsupported platforms before selecting the source.
  const platformId = body.platform_id;
  if (platformId !== 1 && platformId !== 2 && platformId !== 3) return Response.json({ error: "platform_id must be 1, 2, or 3" }, { status: 400 });

  // STEP 2: Use the cookie only for platform 3; otherwise require the body field.
  const installationId = platformId === 3 ? request.cookies.get("installation_id")?.value : body.installation_id;
  if (typeof installationId !== "string" || !UUID_PATTERN.test(installationId)) return Response.json({ error: "installation_id must be a valid UUID" }, { status: 400 });
  return installationId;
}
