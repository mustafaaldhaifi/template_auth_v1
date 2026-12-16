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
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
}

export function validate_platform(platformId: unknown): number | Response {
  const result = platformSchema.safeParse(platformId);
  if (!result.success) return Response.json({ error: "platform_id must be 1, 2, or 3" }, { status: 400 });
  return result.data;
}

export function validate_uuid(value: unknown): value is string {
  return uuidSchema.safeParse(value).success;
}
