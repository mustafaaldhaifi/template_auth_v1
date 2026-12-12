type Credentials = {
  body: Record<string, unknown>;
  email: string;
  password: string;
};

/**
 * Reads shared login and registration credentials from a JSON request.
 * 1. Parse the JSON body and require an object.
 * 2. Validate the email and password fields.
 */
export async function readCredentials(request: Request): Promise<Credentials | Response> {
  // STEP 1: Parse a JSON object from the request.
  let parsed: unknown;
  try {
    parsed = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return Response.json({ error: "email and password are required" }, { status: 400 });
  }
  const body = parsed as Record<string, unknown>;

  // STEP 2: Require non-empty credential strings.
  const { email, password } = body;
  if (typeof email !== "string" || email.trim() === "" ||
      typeof password !== "string" || password === "") {
    return Response.json({ error: "email and password are required" }, { status: 400 });
  }
  return { body, email, password };
}
