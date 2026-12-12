type FieldRule = "string" | "email" | "optionalString" | "integer" | "platform" | NestedFields;
interface NestedFields { [key: string]: FieldRule }
type FieldValue<T extends FieldRule> = T extends NestedFields ? FieldValues<T> : T extends "string" | "email" ? string : T extends "optionalString" ? string | undefined : T extends "platform" ? 1 | 2 | 3 : number;
type FieldValues<T extends Record<string, FieldRule>> = { [K in keyof T]: FieldValue<T[K]> };

/**
 * Validates fields at one level of a JSON object, including nested objects.
 * 1. Require an object at the current level.
 * 2. Check each declared field and return the first validation error.
 */
function validateFields(body: unknown, fields: Record<string, FieldRule>, path = ""): Record<string, unknown> | Response {
  // STEP 1: Require an object for these fields.
  if (body === null || typeof body !== "object" || Array.isArray(body))
    return Response.json({ error: `${path || "JSON body"} is invalid` }, { status: 400 });

  // STEP 2: Validate primitive fields and recurse into nested objects.
  const values: Record<string, unknown> = {};
  for (const [name, rule] of Object.entries(fields)) {
    const value = (body as Record<string, unknown>)[name];
    const fieldPath = path ? `${path}.${name}` : name;
    if (typeof rule === "object") {
      const nested = validateFields(value, rule, fieldPath);
      if (nested instanceof Response) return nested;
      values[name] = nested;
    } else if (rule === "optionalString" && value === undefined) values[name] = undefined;
    else if ((rule === "string" || rule === "optionalString") && typeof value === "string" && value.trim()) values[name] = value;
    else if (rule === "email" && typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) values[name] = value;
    else if (rule === "integer" && typeof value === "number" && Number.isSafeInteger(value)) values[name] = value;
    else if (rule === "platform" && (value === 1 || value === 2 || value === 3)) values[name] = value;
    else return Response.json({ error: `${fieldPath} is invalid` }, { status: 400 });
  }
  return values;
}

/**
 * Reads a JSON request and validates the fields described by the caller.
 * 1. Parse the body and require a JSON object.
 * 2. Validate each requested field and return typed values or a 400 response.
 */
export async function readRequestFields<const T extends Record<string, FieldRule>>(
  request: Request,
  fields: T,
): Promise<FieldValues<T> | Response> {
  // STEP 1: Parse the JSON body.
  let body: unknown;
  try { body = await request.json(); }
  catch { return Response.json({ error: "Invalid JSON body" }, { status: 400 }); }

  // STEP 2: Validate the requested fields at every declared level.
  const values = validateFields(body, fields);
  if (values instanceof Response) return values;
  return values as FieldValues<T>;
}
