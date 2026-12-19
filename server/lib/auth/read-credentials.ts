import { ERRORS } from "../errors/codes";
import { errorResponse, validationError } from "../errors/requests";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { emailSchema, platformSchema, readJsonBody, uuidSchema } from "../validate/request";
import { registerSchema } from "./signup";

const email = z.string().trim().pipe(emailSchema);

export const loginSchema = z.object({
  grant_type: z.literal("password").optional(),
  platform_id: platformSchema,
  installation_id: uuidSchema.optional(),
  email: email.optional(),
  identifier: email.optional(),
  password: z.string().min(1).max(128),
  device_detail: registerSchema.shape.device_detail.optional(),
}).refine(
  values => Boolean(values.email || values.identifier) &&
    (!values.email || !values.identifier || values.email === values.identifier),
  { message: "Provide one email address", path: ["identifier"] },
);

export const refreshTokenSchema = z.object({
  grant_type: z.literal("refresh_token"),
  platform_id: platformSchema,
  installation_id: uuidSchema,
  refresh_token: z.string().length(80)
    .transform(token => token.split("."))
    .pipe(z.tuple([uuidSchema, z.string().regex(/^[A-Za-z0-9_-]{43}$/)]))
    .transform(([id, secret]) => ({ id, token: id + "." + secret })),
});

const credentialsSchema = z.discriminatedUnion("grant_type", [loginSchema, refreshTokenSchema]);
const requestBodySchema = z.looseObject({});

/**
 * Read validated password or refresh credentials from a login request.
 * 1. Reject malformed JSON and non-object bodies.
 * 2. Override browser credentials with cookie values before validating the grant.
 * 3. Reject invalid refresh credentials separately from malformed requests.
 */
export async function readCredentials(request: NextRequest) {
  // STEP 1: Keep the raw fields until the grant-specific schema is selected.
  const parsed = await readJsonBody(request);
  if (parsed instanceof Response) return parsed;
  const body = requestBodySchema.safeParse(parsed.body);
  if (!body.success) return errorResponse(ERRORS.VALIDATION_INVALID_JSON);

  // STEP 2: Missing browser cookies must never fall back to JSON credentials.
  const fields = body.data;
  if (fields.platform_id === 3) {
    fields.installation_id = request.cookies.get("installation_id")?.value;
    fields.refresh_token = request.cookies.get("refresh_token")?.value;
  }
  const result = credentialsSchema.safeParse(fields);
  if (result.success) return result.data;

  // STEP 3: Preserve the authentication failure status for a malformed refresh token.
  if (result.error.issues[0]?.path[0] === "refresh_token") {
    return errorResponse(ERRORS.AUTH_REFRESH_TOKEN_INVALID);
  }
  const field = result.error.issues[0]?.path[0];
  if (field === "platform_id") return errorResponse(ERRORS.VALIDATION_INVALID_PLATFORM);
  if (field === "installation_id") {
    return errorResponse(fields.installation_id === undefined ? ERRORS.DEVICE_INSTALLATION_REQUIRED : ERRORS.DEVICE_INSTALLATION_INVALID);
  }
  return validationError(result.error);
}
