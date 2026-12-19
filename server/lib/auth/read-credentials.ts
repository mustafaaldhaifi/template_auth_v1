import { validationError } from "../errors/requests";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { emailSchema, platformSchema } from "../validate/request";
import { readRequestContext } from "./read-request-context";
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

/**
 * Read and validate password login credentials.
 * 1. Read the request context, allowing a new installation.
 * 2. Validate login fields and attach the resolved ID and generation flag.
 */
export async function readCredentials(request: NextRequest) {
  // STEP 1: Allow new installations while rejecting malformed IDs.
  const context = await readRequestContext(request, true);
  if (context instanceof Response) return context;
  const { body, installationId, generated } = context;

  // STEP 2: Return only validated credentials and trusted installation metadata.
  const result = loginSchema.safeParse(body);
  if (!result.success) return validationError(result.error);
  return { ...result.data, installationId, generated };
}
