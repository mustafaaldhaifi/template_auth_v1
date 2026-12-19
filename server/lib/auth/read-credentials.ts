import { ERRORS } from "../errors/codes";
import { errorResponse, validationError } from "../errors/requests";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { emailSchema, platformSchema, readJsonBody } from "../validate/request";
import { resolveInstallationId } from "./resolve-installation-id";
import { registerSchema } from "./signup";

const email = z.string().trim().pipe(emailSchema);

export const loginSchema = z.object({
  platform_id: platformSchema,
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
 * 2. Resolve the optional installation ID using the shared platform rules.
 * 3. Validate login fields and attach only the resolved ID.
 */
export async function readCredentials(request: NextRequest) {
  // STEP 1: Require a JSON object before selecting the installation ID.
  const parsed = await readJsonBody(request);
  if (parsed instanceof Response) return parsed;
  const body = requestBodySchema.safeParse(parsed.body);
  if (!body.success) return errorResponse(ERRORS.VALIDATION_INVALID_JSON);

  // STEP 2: Allow new installations while rejecting malformed IDs.
  const installationId = resolveInstallationId(request, body.data, true);
  if (installationId instanceof Response) return installationId;

  // STEP 3: The raw body must never override the platform-selected ID.
  const result = loginSchema.safeParse(body.data);
  if (!result.success) return validationError(result.error);
  return { ...result.data, installation_id: installationId };
}
