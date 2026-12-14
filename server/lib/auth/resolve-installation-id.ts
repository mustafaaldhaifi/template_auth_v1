import type { NextRequest } from "next/server";

const UUID_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * Resolves a request's installation ID from the platform-specific source.
 * 1. Require a supported platform ID.
 * 2. Read the browser cookie or body field, allowing an absent browser cookie only when requested.
 * 3. Validate a provided UUID before returning it.
 */
export function resolveInstallationId(request: NextRequest, body: Record<string, unknown>): string | Response;
export function resolveInstallationId(request: NextRequest, body: Record<string, unknown>, optional: boolean): string | undefined | Response;
export function resolveInstallationId(request: NextRequest, body: Record<string, unknown>, optional = false): string | undefined | Response {
  // STEP 1: Reject unsupported platforms before selecting the source.
  const platformId = body.platform_id;
  if (platformId !== 1 && platformId !== 2 && platformId !== 3) return Response.json({ error: "platform_id must be 1, 2, or 3" }, { status: 400 });

  // STEP 2: Only platform 3 may omit its cookie when the caller allows it.
  const installationId = platformId === 3 ? request.cookies.get("installation_id")?.value : body.installation_id;
  if (installationId === undefined && optional && platformId === 3) return undefined;

  // STEP 3: Reject malformed values from the selected source.
  if (typeof installationId !== "string" || !UUID_PATTERN.test(installationId)) {
    const source = platformId === 3 ? "cookie" : "request body";
    return Response.json({ error: `installation_id in the ${source} must be a valid UUID` }, { status: 400 });
  }
  return installationId;
}
