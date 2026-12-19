import type { NextRequest } from "next/server";

/** Require same-origin POSTs when setting or accepting browser session cookies. */
export function hasTrustedOrigin(request: NextRequest): boolean {
  const site = request.headers.get("sec-fetch-site");
  return request.headers.get("origin") === request.nextUrl.origin &&
    (site === null || site === "same-origin");
}
