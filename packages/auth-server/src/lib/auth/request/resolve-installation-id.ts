import { randomUUID } from "node:crypto";
import { ERRORS } from "../errors/codes";
import { errorResponse } from "../errors/requests";
import type { NextRequest } from "next/server";
import { validate_platform, validate_uuid } from "../validate/request";

/**
 * Resolves the installation ID from the source used by the platform.
 * 1. Validate the platform.
 * 2. Read the cookie for platform 3 or the body for platforms 1 and 2.
 * 3. Generate a missing optional ID, rejecting missing required or malformed IDs.
 */
export function resolveInstallationId(
  request: NextRequest,
  body: Record<string, unknown>,
  optional = false,
): { installationId: string; generated: boolean } | Response {
  // STEP 1: Validate the platform before choosing the ID source.
  const platform = validate_platform(body.platform_id);
  if (platform instanceof Response) return platform;

  // STEP 2: Read the ID from the platform-specific source.
  const installationId = platform === 3 ? request.cookies.get("installation_id")?.value : body.installation_id;

  // STEP 3: Generate only on absence so malformed IDs never silently change.
  if (installationId === undefined) {
    if (!optional) return errorResponse(ERRORS.DEVICE_INSTALLATION_REQUIRED);
    return { installationId: randomUUID(), generated: true };
  }
  if (!validate_uuid(installationId)) return errorResponse(ERRORS.DEVICE_INSTALLATION_INVALID);
  return { installationId, generated: false };
}
