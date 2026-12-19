import { ERRORS } from "../errors/codes";
import { errorResponse, validationError } from "../errors/requests";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { emailSchema, platformSchema, readJsonBody, uuidSchema } from "../validate/request";
import { registerSchema } from "./signup";

const email = z.string().trim().pipe(emailSchema);

export const loginSchema = z.object({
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

const requestBodySchema = z.looseObject({});

/**
 * Read and validate password login credentials.
 * 1. Reject malformed JSON and non-object bodies.
 * 2. Select the browser installation cookie and validate the login fields.
 * 3. Map platform and installation errors before returning other validation issues.
 */
export async function readCredentials(request: NextRequest) {
  // STEP 1: Require a JSON object before selecting the installation ID.
  const parsed = await readJsonBody(request);
  if (parsed instanceof Response) return parsed;
  const body = requestBodySchema.safeParse(parsed.body);
  if (!body.success) return errorResponse(ERRORS.VALIDATION_INVALID_JSON);

  // STEP 2: Browser installation IDs come exclusively from the cookie.
  const fields = body.data;
  if (fields.platform_id === 3) {
    fields.installation_id = request.cookies.get("installation_id")?.value;
  }
  const result = loginSchema.safeParse(fields);
  if (result.success) return result.data;

  // STEP 3: Preserve dedicated error codes for platform and device failures.
  const field = result.error.issues[0]?.path[0];
  if (field === "platform_id") return errorResponse(ERRORS.VALIDATION_INVALID_PLATFORM);
  if (field === "installation_id") {
    return errorResponse(ERRORS.DEVICE_INSTALLATION_INVALID);
  }
  return validationError(result.error);
}
