import type { NextRequest } from "next/server";

/** Require the same origin when setting session cookies or authorizing unsafe API requests. */
export function hasTrustedOrigin(request: NextRequest): boolean {
  const site = request.headers.get("sec-fetch-site");
  return request.headers.get("origin") === request.nextUrl.origin &&
    (site === null || site === "same-origin");
}
