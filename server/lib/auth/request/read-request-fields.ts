import { ERRORS } from "../errors/codes";
import { errorResponse } from "../errors/requests";
import type { NextRequest } from "next/server";
import { readJsonBody } from "../validate/request";
import { resolveInstallationId } from "./resolve-installation-id";

type PrimitiveRule = "string" | "email" | "uuid" | "optionalString" | "integer" | "platform";
type TextRule = { type: "string" | "email" | "uuid" | "optionalString"; required?: boolean; length?: number; minLength?: number; maxLength?: number };
type NumberRule = { type: "integer" | "platform"; required?: boolean };
type ObjectRule = { type: "object"; fields: NestedFields; required?: boolean };
type ConfigRule = TextRule | NumberRule | ObjectRule;
type FieldRule = PrimitiveRule | ConfigRule | NestedFields;
interface NestedFields { [key: string]: FieldRule }
type PrimitiveValue<T extends PrimitiveRule> = T extends "string" | "email" | "uuid" ? string : T extends "optionalString" ? string | undefined : T extends "platform" ? 1 | 2 | 3 : number;
type ConfigValue<T extends ConfigRule> = T extends ObjectRule ? FieldValues<T["fields"]> : T extends { type: infer K extends PrimitiveRule } ? PrimitiveValue<K> : never;
type FieldValue<T extends FieldRule> = T extends ConfigRule ? ConfigValue<T> | (T extends { required: false } ? undefined : never) : T extends NestedFields ? FieldValues<T> : T extends PrimitiveRule ? PrimitiveValue<T> : never;
type FieldValues<T extends Record<string, FieldRule>> = { [K in keyof T]: FieldValue<T[K]> };

function isConfigRule(rule: FieldRule): rule is ConfigRule {
  return typeof rule === "object" && "type" in rule &&
    (rule.type === "string" || rule.type === "email" || rule.type === "uuid" || rule.type === "optionalString" ||
      rule.type === "integer" || rule.type === "platform" || rule.type === "object");
}

/**
 * Validates fields at one level of a JSON object, including nested objects.
 * 1. Require an object at the current level.
 * 2. Check required fields, nested values, and text lengths.
 */
function validateFields(body: unknown, fields: Record<string, FieldRule>, path = ""): Record<string, unknown> | Response {
  // STEP 1: Require an object for these fields.
  if (body === null || typeof body !== "object" || Array.isArray(body))
    return errorResponse(ERRORS.VALIDATION_FAILED, { errors: [`${path || "JSON body"} is invalid`] });

  // STEP 2: Validate required values and recurse into nested objects.
  const values: Record<string, unknown> = {};
  for (const [name, rule] of Object.entries(fields)) {
    const value = (body as Record<string, unknown>)[name];
    const fieldPath = path ? `${path}.${name}` : name;
    const config = isConfigRule(rule) ? rule : null;
    if (config?.required === false && value === undefined) {
      values[name] = undefined;
      continue;
    }
    if (config?.type === "object" || (typeof rule === "object" && !config)) {
      const nested = validateFields(value, config?.type === "object" ? config.fields : rule as NestedFields, fieldPath);
      if (nested instanceof Response) return nested;
      values[name] = nested;
    } else {
      const kind = config?.type ?? rule;
      const textRule = config && (config.type === "string" || config.type === "email" || config.type === "uuid" || config.type === "optionalString") ? config : null;
      if (kind === "optionalString" && value === undefined) values[name] = undefined;
      else if ((kind === "string" || kind === "optionalString" || kind === "email" || kind === "uuid") &&
        typeof value === "string" && value.trim() &&
        (kind !== "email" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) &&
        (kind !== "uuid" || /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)) &&
        (!textRule || ((textRule.length === undefined || value.length === textRule.length) &&
          (textRule.minLength === undefined || value.length >= textRule.minLength) &&
          (textRule.maxLength === undefined || value.length <= textRule.maxLength)))) values[name] = value;
      else if (kind === "integer" && typeof value === "number" && Number.isSafeInteger(value)) values[name] = value;
      else if (kind === "platform" && (value === 1 || value === 2 || value === 3)) values[name] = value;
      else return errorResponse(ERRORS.VALIDATION_FAILED, { errors: [`${fieldPath} is invalid`] });
    }
  }
  return values;
}

/**
 * Reads a JSON request and validates the fields described by the caller.
 * 1. Parse the body and require a JSON object.
 * 2. Resolve the installation ID from its platform-specific source when requested.
 * 3. Validate each requested field and return typed values or a 400 response.
 */
export async function readRequestFields<const T extends Record<string, FieldRule>>(
  request: NextRequest,
  fields: T,
): Promise<FieldValues<T> | Response> {
  // STEP 1: Parse the JSON body.
  const parsed = await readJsonBody(request);
  if (parsed instanceof Response) return parsed;
  let body = parsed.body;

  // STEP 2: Supply the platform-specific installation ID to field validation.
  if (body !== null && typeof body === "object" && !Array.isArray(body) && "installation_id" in fields) {
    const installationRule = fields.installation_id;
    const optional = isConfigRule(installationRule) && installationRule.required === false;
    const installation = resolveInstallationId(request, body as Record<string, unknown>, optional);
    if (installation instanceof Response) return installation;
    body = { ...body, installation_id: installation.installationId };
  }

  // STEP 3: Validate the requested fields at every declared level.
  const values = validateFields(body, fields);
  if (values instanceof Response) return values;
  return values as FieldValues<T>;
}
