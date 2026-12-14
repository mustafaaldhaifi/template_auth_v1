import type { NextRequest } from "next/server";
import { readCredentials } from "../../../../lib/auth/read-credentials";
import { resolveInstallationId } from "../../../../lib/auth/resolve-installation-id";
import { Devices_T_MS } from "../../../../lib/auth/database/devices";
import { getUser } from "../../../../lib/db/neon/db";

/**
 * Reads login credentials from the request and returns the matching user.
 * 1. Read and validate shared credentials.
 * 2. Require an existing device for the platform installation ID.
 * 3. Look up the user and return the result.
 */
export async function POST(request: NextRequest): Promise<Response> {
  // STEP 1: Read the credentials or return their validation response.
  const credentials = await readCredentials(request);
  if (credentials instanceof Response) return credentials;

  // STEP 2: Require the platform's installation ID and its registered device.
  const installation_id = resolveInstallationId(request, credentials.body);
  if (installation_id instanceof Response) return installation_id;
  if ((await Devices_T_MS.read(installation_id)) === null)
    return Response.json({ error: "Registered device required" }, { status: 400 });

  // STEP 3: Return the user found with these credentials.
  const user = await getUser(credentials.email, credentials.password);

  // const user_id = "user-1";
  // const installation_id = "410a74ad-f245-42ae-98e5-1a96e87950fc";
  // const token_id = "";
  // const jwt = await createJWT(user_id, installation_id, token_id);

  return Response.json(user);
}
