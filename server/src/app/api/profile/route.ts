import type { NextRequest } from "next/server";
import { authenticateRequest } from "../../../../lib/auth/jwt/authenticate-request";

/**
 * Returns a profile response for an authenticated request.
 * 1. Authenticate the request through the shared validator.
 * 2. Return the verified user ID.
 */
export async function POST(request: NextRequest): Promise<Response> {

  return Response.json({  });
}
