import { ERRORS } from "../errors/codes";
import { errorResponse } from "../errors/requests";
import z from "zod";

export const UUID_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const uuidSchema = z.string().regex(UUID_PATTERN);
export const platformSchema = z.union([z.literal(1), z.literal(2), z.literal(3)]);
export const emailSchema = z.email().max(254).transform(value => value.toLowerCase());

export const nonBlank = (maxLength: number) =>
  z
    .string()
    .max(maxLength)
    .refine((value) => value.trim().length > 0);

/** Parses a JSON request body and returns a 400 response for invalid JSON. */
export async function readJsonBody(request: Request): Promise<{ body: unknown } | Response> {
  try {
    return { body: await request.json() };
  } catch {
    return errorResponse(ERRORS.VALIDATION_INVALID_JSON);
  }
}

export function validate_platform(platformId: unknown): number | Response {
  const result = platformSchema.safeParse(platformId);
  if (!result.success) return errorResponse(ERRORS.VALIDATION_INVALID_PLATFORM);
  return result.data;
}

export function validate_uuid(value: unknown): value is string {
  return uuidSchema.safeParse(value).success;
}
