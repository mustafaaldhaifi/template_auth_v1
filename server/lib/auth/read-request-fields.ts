type TextRule = { type: "string" | "email" | "optionalString"; length?: number; minLength?: number; maxLength?: number };
type FieldRule = "string" | "email" | "optionalString" | "integer" | "platform" | TextRule | NestedFields;
interface NestedFields { [key: string]: FieldRule }
type FieldValue<T extends FieldRule> = T extends TextRule ? (T["type"] extends "optionalString" ? string | undefined : string) : T extends NestedFields ? FieldValues<T> : T extends "string" | "email" ? string : T extends "optionalString" ? string | undefined : T extends "platform" ? 1 | 2 | 3 : number;
type FieldValues<T extends Record<string, FieldRule>> = { [K in keyof T]: FieldValue<T[K]> };

function isTextRule(rule: FieldRule): rule is TextRule {
  return typeof rule === "object" && "type" in rule &&
    (rule.type === "string" || rule.type === "email" || rule.type === "optionalString");
}

/**
 * Validates fields at one level of a JSON object, including nested objects.
 * 1. Require an object at the current level.
 * 2. Check nested fields and text lengths, returning the first validation error.
 */
function validateFields(body: unknown, fields: Record<string, FieldRule>, path = ""): Record<string, unknown> | Response {
  // STEP 1: Require an object for these fields.
  if (body === null || typeof body !== "object" || Array.isArray(body))
    return Response.json({ error: `${path || "JSON body"} is invalid` }, { status: 400 });

  // STEP 2: Validate field types and lengths, recursing into nested objects.
  const values: Record<string, unknown> = {};
  for (const [name, rule] of Object.entries(fields)) {
    const value = (body as Record<string, unknown>)[name];
    const fieldPath = path ? `${path}.${name}` : name;
    if (typeof rule === "object" && !isTextRule(rule)) {
      const nested = validateFields(value, rule, fieldPath);
      if (nested instanceof Response) return nested;
      values[name] = nested;
    } else {
      const kind = isTextRule(rule) ? rule.type : rule;
      if (kind === "optionalString" && value === undefined) values[name] = undefined;
      else if ((kind === "string" || kind === "optionalString" || kind === "email") &&
        typeof value === "string" && value.trim() &&
        (kind !== "email" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) &&
        (!isTextRule(rule) || ((rule.length === undefined || value.length === rule.length) &&
          (rule.minLength === undefined || value.length >= rule.minLength) &&
          (rule.maxLength === undefined || value.length <= rule.maxLength)))) values[name] = value;
      else if (kind === "integer" && typeof value === "number" && Number.isSafeInteger(value)) values[name] = value;
      else if (kind === "platform" && (value === 1 || value === 2 || value === 3)) values[name] = value;
      else return Response.json({ error: `${fieldPath} is invalid` }, { status: 400 });
    }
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
