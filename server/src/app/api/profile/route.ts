import type { NextRequest } from "next/server";
import { authenticateRequest } from "../../../../lib/jwt/authenticate-request";

/**
 * Returns a profile response for an authenticated request.
 * 1. Authenticate the request through the shared validator.
 * 2. Return the verified user ID.
 */
export async function POST(request: NextRequest): Promise<Response> {
  // STEP 1: Reject unauthenticated requests with the shared response.
  const auth = await authenticateRequest(request);
  if (auth instanceof Response) return auth;

  // STEP 2: Return the authenticated user ID.
  return Response.json({ user_id: auth.user_id });
}
