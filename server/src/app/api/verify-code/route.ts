import type { NextRequest } from "next/server";
import { z } from "zod";
import { readJsonBody } from "../../../../lib/validate/request";
import { error_input } from "../../../../lib/errors/requests";

const emailSchema = z.object({ email: z.email().max(254) });

/**
 * Requires a valid email in the verification request.
 * 1. Parse the JSON body.
 * 2. Validate its email with Zod.
 * 3. Return the validated email in JSON.
 */
export async function POST(request: NextRequest): Promise<Response> {
  // STEP 1: Read the request body.
  const parsed = await readJsonBody(request);
  if (parsed instanceof Response) return parsed;

  // STEP 2: Require a valid email.
  const email = emailSchema.safeParse(parsed.body);
  if (!email.success) return error_input("email is invalid");

  // STEP 3: Return the email string from the successful Zod result.
  return Response.json({ email: email.data.email });
}
