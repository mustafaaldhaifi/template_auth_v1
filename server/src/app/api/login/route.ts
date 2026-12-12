import { readCredentials } from "../../../../lib/auth/read-credentials";
import { getUser } from "../../../../lib/db/neon/db";

/**
 * Reads login credentials from the request and returns the matching user.
 * 1. Read and validate shared credentials.
 * 2. Look up the user and return the result.
 */
export async function POST(request: Request): Promise<Response> {
  // STEP 1: Read the credentials or return their validation response.
  const credentials = await readCredentials(request);
  if (credentials instanceof Response) return credentials;

  // STEP 2: Return the user found with these credentials.
  const user = await getUser(credentials.email, credentials.password);

  // const user_id = "user-1";
  // const installation_id = "410a74ad-f245-42ae-98e5-1a96e87950fc";
  // const token_id = "";
  // const jwt = await createJWT(user_id, installation_id, token_id);

  return Response.json(user);
}
