import type { DeviceDetail, PlatformId } from "@mustafaaldhaifi/auth-types";
import { AUTH_VALIDATION, VERIFICATION_CODE_LENGTH } from "../policy";
import { ERRORS } from "../errors/codes";
import { errorResponse } from "../errors/requests";
import z from "zod";

export const UUID_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const uuidSchema = z.string().regex(UUID_PATTERN);
export const platformSchema = z.union([z.literal(1), z.literal(2), z.literal(3)]) satisfies z.ZodType<PlatformId>;
export const emailSchema = z.email().max(AUTH_VALIDATION.emailMaxLength).transform(value => value.toLowerCase());

export const nonBlank = (maxLength: number) =>
  z
    .string()
    .max(maxLength)
    .refine((value) => value.trim().length > 0);

export const deviceDetailSchema = z.object({
  name: nonBlank(AUTH_VALIDATION.deviceNameMaxLength),
  os_version: nonBlank(AUTH_VALIDATION.osVersionMaxLength),
}) satisfies z.ZodType<DeviceDetail>;
export type { DeviceDetail } from "@mustafaaldhaifi/auth-types";
export const signupNameSchema = nonBlank(AUTH_VALIDATION.nameMaxLength);
export const verificationCodeSchema = z.string().regex(new RegExp(`^[0-9]{${VERIFICATION_CODE_LENGTH}}$`));
export const phoneSchema = z.string().regex(/^\+[1-9]\d{1,14}$/);
export const identifierSchema = z.string().trim().pipe(
  z.union([
    emailSchema.transform(value => ({ type: "email" as const, value })),
    phoneSchema.transform(value => ({ type: "phone" as const, value })),
  ]),
);

export const contactFields = {
  email: z.string().trim().pipe(emailSchema).optional(),
  identifier: identifierSchema.optional(),
};

export function resolveContact<T extends { email?: string; identifier?: z.infer<typeof identifierSchema> }>(
  fields: T, context: z.RefinementCtx,
) {
  const { email, identifier, ...rest } = fields;
  if ((!email && !identifier) || (email && identifier && email !== identifier.value)) {
    context.addIssue({ code: "custom", message: "Provide one identifier", path: ["identifier"] });
    return z.NEVER;
  }
  return { ...rest, identifier: identifier ?? { type: "email" as const, value: email! } };
}

export const signupAttemptFields = {
  identifier: identifierSchema,
  platform_id: platformSchema,
  code_identifier: uuidSchema.transform(id => id.toLowerCase()),
};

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
