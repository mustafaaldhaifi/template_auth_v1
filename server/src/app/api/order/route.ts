import type { NextRequest } from "next/server";
import { authenticateRequest } from "../../../../lib/jwt/authenticate-request";

/**
 * Returns order data for an authenticated request.
 * 1. Authenticate the request through the shared validator.
 * 2. Return the existing order response.
 */
export async function POST(request: NextRequest): Promise<Response> {
  // STEP 1: Reject unauthenticated requests.
  const auth = await authenticateRequest(request);
  if (auth instanceof Response) return auth;

  // STEP 2: Return the order response.
  return Response.json("order data");
}
