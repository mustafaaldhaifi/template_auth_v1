import { SERVER_CONFIG } from "../../config/constants";
import type { NextRequest } from "next/server";

/** Allow same-origin browser requests through the deployed frontend rewrite. */
export function hasTrustedOrigin(request: NextRequest): boolean {
  const site = request.headers.get("sec-fetch-site");
  const origin = request.headers.get("origin");
  const frontend = process.env.WEB_ORIGIN || SERVER_CONFIG.web.defaultOrigin;
  return (origin === request.nextUrl.origin || origin === frontend) &&
    (site === null || site === "same-origin");
}
