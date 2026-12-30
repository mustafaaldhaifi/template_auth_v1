import type { NextRequest } from "next/server";
import { z } from "zod";
import { ERRORS } from "../errors/codes";
import { errorResponse, validationError } from "../errors/requests";
import { hasTrustedOrigin } from "../security/browser-origin";
import { readJsonBody } from "../validate/request";
import { resolveInstallationId } from "./resolve-installation-id";

const requestBodySchema = z.looseObject({});

/**
 * Read the request or a copy and resolve the installation before route-specific validation.
 * 1. Reject malformed JSON and non-object bodies.
 * 2. Require a valid installation ID unless generation is explicitly allowed.
 * 3. Validate and transform the route fields.
 * 4. Require a trusted browser origin unless the route explicitly opts out.
 */
export async function readRequestContext<S extends z.ZodType>(
  request: NextRequest,
  schema: S,
  options: { allowNewInstallation?: boolean; requireTrustedOrigin?: boolean; preserveBody?: boolean } = {},
): Promise<{ body: z.output<S>; browser: boolean; installationId: string; generated: boolean } | Response> {
  // STEP 1: Preserve fields for the route's Zod schema.
  const parsed = await readJsonBody(options.preserveBody ? request.clone() : request);
  if (parsed instanceof Response) return parsed;
  const body = requestBodySchema.safeParse(parsed.body);
  if (!body.success) return errorResponse(ERRORS.VALIDATION_INVALID_JSON);

  // STEP 2: Keep the resolved ID separate from client-supplied fields.
  const installation = resolveInstallationId(request, body.data, options.allowNewInstallation ?? false);
  if (installation instanceof Response) return installation;

  // STEP 3: Run refinements and transforms before exposing the typed body.
  const result = await schema.safeParseAsync(body.data);
  if (!result.success) return validationError(result.error);

  // STEP 4: Use the same validated platform that selected the installation source.
  const browser = body.data.platform_id === 3;
  if (browser && options.requireTrustedOrigin !== false && !hasTrustedOrigin(request)) {
    return errorResponse(ERRORS.AUTH_ORIGIN_REJECTED);
  }
  return { body: result.data, browser, ...installation };
}
