import type { AuthConfigResponse } from "@mustafaaldhaifi/auth-types";
import { AUTH_FEATURES } from "../../features";

// Only validated public feature values belong in this unauthenticated response.
export function GET() {
  return Response.json({ features: AUTH_FEATURES } satisfies AuthConfigResponse, {
    headers: { "Cache-Control": "no-store" },
  });
}
