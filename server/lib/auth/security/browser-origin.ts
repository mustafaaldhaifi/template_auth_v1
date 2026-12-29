import type { NextRequest } from "next/server";

export function getWebOrigin() {
  const origin = process.env.WEB_ORIGIN?.trim().replace(/\/+$/, "");
  if (!origin || !/^https?:\/\//i.test(origin) || !URL.canParse(origin)) return undefined;
  const url = new URL(origin);
  return url.origin === origin ? origin : undefined;
}

/**
 * Accept browser writes only from the API or configured frontend.
 * 1. Read the received origin and fetch metadata.
 * 2. Compare both values with the trusted origins and log safe rejection details.
 */
export function hasTrustedOrigin(request: NextRequest): boolean {
  // STEP 1: Rewrites may change the origin seen by the API.
  const site = request.headers.get("sec-fetch-site");
  const origin = request.headers.get("origin");
  const frontend = getWebOrigin();

  // STEP 2: Preserve the existing CSRF decision while recording only public origin metadata.
  const trustedOrigin = origin === request.nextUrl.origin || origin === frontend;
  const trustedSite = site === null || site === "same-origin";
  if (!trustedOrigin || !trustedSite) {
    // NOTE: Never log cookies, authorization headers or request bodies.
    const receivedOrigin =
      origin && URL.canParse(origin) && new URL(origin).origin === origin ? origin : null;
    console.warn("auth_origin_rejected", {
      receivedOrigin,
      backendOrigin: request.nextUrl.origin,
      frontendOrigin: frontend ?? null,
      fetchSite: site,
      path: request.nextUrl.pathname,
    });
  }
  return trustedOrigin && trustedSite;
}
