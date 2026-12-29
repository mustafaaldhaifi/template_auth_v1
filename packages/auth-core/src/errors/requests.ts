import type { AuthErrorResponse } from "@mustafaaldhaifi/auth-types";
import type { ZodError } from "zod";
import { ERRORS, type ErrorDefinition } from "./codes";

type ErrorOptions = { errors?: string[]; hideDetails?: boolean };

/** Explicit visibility overrides the default for this error only. */
export function errorResponse(definition: ErrorDefinition, options: ErrorOptions = {}): Response {
  const { code, status, message, hideDetails } = definition;
  const hidden = options.hideDetails ?? hideDetails;
  const payload: AuthErrorResponse = hidden ? { code } : { code, message, errors: options.errors ?? [] };
  return Response.json(payload, { status });
}

/** Report each invalid field once without echoing submitted values. */
export function validationError(error: ZodError): Response {
  const fields = new Set(error.issues.map(issue => issue.path.join(".") || "JSON body"));
  return errorResponse(ERRORS.VALIDATION_FAILED, {
    errors: Array.from(fields, field => `${field} is invalid`),
  });
}
