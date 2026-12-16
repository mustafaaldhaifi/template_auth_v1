import z from "zod";

export const UUID_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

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
  if (platformId !== 1 && platformId !== 2 && platformId !== 3) return Response.json({ error: "platform_id must be 1, 2, or 3" }, { status: 400 });
  return platformId;
}

export function validate_uuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}
