// import type { NextRequest } from "next/server";
// import { validate_platform, validate_uuid } from "../validate/request";
// import { randomUUID } from "crypto";

// /**
//  * Resolves a request's installation ID from the platform-specific source.
//  * 1. Require a supported platform ID.
//  * 2. Read the browser cookie or body field, allowing absence only when requested.
//  * 3. Validate a provided UUID before returning it.
//  */
// export async function resolveInstallationId(request: NextRequest, body: Record<string, unknown>, optional = false): string | undefined | Response {
//   // STEP 1: Reject unsupported platforms before selecting the source.
//   const platform = validate_platform(body.platform_id);
//   if (platform instanceof Response) return platform;
//   const platform_id = platform;
//   // STEP 2: Select the platform source and allow an absent optional value.
//   let installation_id: string;
//   if (platform_id === 3) {
//     const installation_id_from_cookie = request.cookies.get("installation_id")?.value;
//     if (validate_uuid(installation_id_from_cookie)) {
//       installation_id = installation_id_from_cookie;
//     } else {
//       installation_id = randomUUID();
//     }
//   } else {
//     const installation_id_from_body = body.installation_id;
//     if (validate_uuid(installation_id_from_body)) {
//       installation_id = installation_id_from_body;
//     }
//     installation_id = randomUUID();
//   }

//   // STEP 3: Reject malformed values from the selected source.
//   // if (typeof installationId !== "string" || !UUID_PATTERN.test(installationId)) {
//   //   const source = platform_id === 3 ? "cookie" : "request body";
//   //   return Response.json({ error: `installation_id in the ${source} must be a valid UUID` }, { status: 400 });
//   // }
//   return installationId;
// }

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
  if (installationId === undefined && optional) return undefined;
  if (!validate_uuid(installationId)) {
    const source = platform === 3 ? "cookie" : "request body";
    return Response.json({ error: `installation_id in the ${source} must be a valid UUID` }, { status: 400 });
  }

  return installationId;
}
