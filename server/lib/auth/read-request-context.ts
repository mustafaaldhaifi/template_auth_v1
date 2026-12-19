import type { NextRequest } from "next/server";
import { z } from "zod";
import { ERRORS } from "../errors/codes";
import { errorResponse } from "../errors/requests";
import { readJsonBody } from "../validate/request";
import { resolveInstallationId } from "./resolve-installation-id";

const requestBodySchema = z.looseObject({});

/**
 * Read the request once and resolve the installation before route-specific validation.
 * 1. Reject malformed JSON and non-object bodies.
 * 2. Require a valid installation ID unless generation is explicitly allowed.
 */
export async function readRequestContext(request: NextRequest, optional = false) {
  // STEP 1: Preserve fields for the route's Zod schema.
  const parsed = await readJsonBody(request);
  if (parsed instanceof Response) return parsed;
  const body = requestBodySchema.safeParse(parsed.body);
  if (!body.success) return errorResponse(ERRORS.VALIDATION_INVALID_JSON);

  // STEP 2: Keep the resolved ID separate from client-supplied fields.
  const installation = resolveInstallationId(request, body.data, optional);
  if (installation instanceof Response) return installation;
  return { body: body.data, ...installation };
}
