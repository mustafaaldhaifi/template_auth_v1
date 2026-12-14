/** Parses a JSON request body and returns a 400 response for invalid JSON. */
export async function readJsonBody(request: Request): Promise<{ body: unknown } | Response> {
  try {
    return { body: await request.json() };
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
}

