import type { NextRequest } from "next/server";

/** Allow same-origin browser requests through the deployed frontend rewrite. */
export function hasTrustedOrigin(request: NextRequest): boolean {
  const site = request.headers.get("sec-fetch-site");
  const origin = request.headers.get("origin");
  const frontend = process.env.WEB_ORIGIN || "https://template-auth-web.vercel.app";
  return (origin === request.nextUrl.origin || origin === frontend) &&
    (site === null || site === "same-origin");
}
