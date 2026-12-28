import type { NextRequest } from "next/server";

export function getWebOrigin() {
  const origin = process.env.WEB_ORIGIN?.trim().replace(/\/+$/, "");
  if (!origin || !/^https?:\/\//i.test(origin) || !URL.canParse(origin)) return undefined;
  const url = new URL(origin);
  return url.origin === origin ? origin : undefined;
}

/** Allow same-origin browser requests through the deployed frontend rewrite. */
export function hasTrustedOrigin(request: NextRequest): boolean {
  const site = request.headers.get("sec-fetch-site");
  const origin = request.headers.get("origin");
  const frontend = getWebOrigin();
  return (origin === request.nextUrl.origin || origin === frontend) &&
    (site === null || site === "same-origin");
}
