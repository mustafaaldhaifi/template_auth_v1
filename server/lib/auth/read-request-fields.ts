type FieldRule = "string" | "email" | "optionalString" | "integer" | "platform";
type FieldValue<T extends FieldRule> = T extends "string" | "email" ? string : T extends "optionalString" ? string | undefined : T extends "platform" ? 1 | 2 | 3 : number;
type FieldValues<T extends Record<string, FieldRule>> = { [K in keyof T]: FieldValue<T[K]> };

/**
 * Reads a JSON request and validates the fields described by the caller.
 * 1. Parse the body and require a JSON object.
 * 2. Validate each requested field and return typed values or a 400 response.
 */
export async function readRequestFields<const T extends Record<string, FieldRule>>(
  request: Request,
  fields: T,
): Promise<FieldValues<T> | Response> {
  // STEP 1: Parse a JSON object.
  let body: unknown;
  try { body = await request.json(); }
  catch { return Response.json({ error: "Invalid JSON body" }, { status: 400 }); }
  if (body === null || typeof body !== "object" || Array.isArray(body))
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });

  // STEP 2: Check the declared fields before returning their values.
  const values: Record<string, string | number | undefined> = {};
  for (const [name, rule] of Object.entries(fields)) {
    const value = (body as Record<string, unknown>)[name];
    if (rule === "optionalString" && value === undefined) values[name] = undefined;
    else if ((rule === "string" || rule === "optionalString") && typeof value === "string" && value.trim()) values[name] = value;
    else if (rule === "email" && typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) values[name] = value;
    else if (rule === "integer" && typeof value === "number" && Number.isSafeInteger(value)) values[name] = value;
    else if (rule === "platform" && (value === 1 || value === 2 || value === 3)) values[name] = value;
    else return Response.json({ error: `${name} is invalid` }, { status: 400 });
  }
  return values as FieldValues<T>;
}
