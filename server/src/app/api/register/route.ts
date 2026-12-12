import { readCredentials } from "../../../../lib/auth/read-credentials";
import { addUser } from "../../../../lib/db/neon/db";

/**
 * Registers a user from the supplied name and credentials.
 * 1. Read and validate shared credentials.
 * 2. Require first and last names.
 * 3. Add the user and return the stored row.
 */
export async function POST(request: Request): Promise<Response> {
  // STEP 1: Read the credentials or return their validation response.
  const credentials = await readCredentials(request);
  if (credentials instanceof Response) return credentials;

  // STEP 2: Validate the registration-specific name fields.
  const { first_name, last_name } = credentials.body;
  if (typeof first_name !== "string" || first_name.trim() === "" ||
      typeof last_name !== "string" || last_name.trim() === "") {
    return Response.json({ error: "first_name and last_name are required" }, { status: 400 });
  }

  // STEP 3: Store the user with the validated inputs.
  const rows = await addUser(first_name, last_name, credentials.email, credentials.password);

  return Response.json(rows);
}
