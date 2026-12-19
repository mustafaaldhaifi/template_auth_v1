import { ERRORS } from "../errors/codes";
import { errorResponse } from "../errors/requests";
import type { NextRequest } from "next/server";
import { validate_platform, validate_uuid } from "../validate/request";

/**
 * Resolves the installation ID from the source used by the platform.
 * 1. Validate the platform.
 * 2. Read the cookie for platform 3 or the body for platforms 1 and 2.
 * 3. Allow a missing ID only when optional, and reject invalid UUIDs.
 */
export function resolveInstallationId(request: NextRequest, body: Record<string, unknown>): string | Response;
export function resolveInstallationId(request: NextRequest, body: Record<string, unknown>, optional: boolean): string | undefined | Response;
export function resolveInstallationId(request: NextRequest, body: Record<string, unknown>, optional = false): string | undefined | Response {
  // STEP 1: Validate the platform before choosing the ID source.
  const platform = validate_platform(body.platform_id);
  if (platform instanceof Response) return platform;

  // STEP 2: Read the ID from the platform-specific source.
  const installationId = platform === 3 ? request.cookies.get("installation_id")?.value : body.installation_id;

  // STEP 3: Handle absence and reject malformed IDs.
  if (installationId === undefined) {
    return optional ? undefined : errorResponse(ERRORS.DEVICE_INSTALLATION_REQUIRED);
  }
  if (!validate_uuid(installationId)) return errorResponse(ERRORS.DEVICE_INSTALLATION_INVALID);
  return installationId;
}
