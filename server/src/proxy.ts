import { SERVER_CONFIG } from "../lib/config/constants";
import { NextResponse, type NextRequest } from "next/server";
import { uuidSchema } from "../lib/auth/validate/request";
import { hasTrustedOrigin } from "../lib/auth/security/browser-origin";
import { ERRORS } from "../lib/auth/errors/codes";
import { errorResponse } from "../lib/auth/errors/requests";

/**
 * Protect cookie-authenticated API writes and renew browser installation cookies.
 * 1. Reject unsafe API requests with session cookies from untrusted origins.
 * 2. Continue requests with missing or malformed installation cookies unchanged.
 * 3. Renew the same valid identifier for one year from this response.
 */
export function proxy(request: NextRequest) {
  // STEP 1: A bearer header must not bypass CSRF checks when auth cookies are present.
  const api = request.nextUrl.pathname === "/api" || request.nextUrl.pathname.startsWith("/api/");
  const unsafe = !["GET", "HEAD", "OPTIONS"].includes(request.method);
  const authenticatedCookie = request.cookies.has("access_token") || request.cookies.has("session");
  if (api && unsafe && authenticatedCookie && !hasTrustedOrigin(request)) {
    return errorResponse(ERRORS.AUTH_ORIGIN_REJECTED);
  }

  // STEP 2: Leave creation and validation errors to the existing auth routes.
  const response = NextResponse.next();
  const installation = uuidSchema.safeParse(request.cookies.get("installation_id")?.value);
  if (!installation.success) return response;

  // STEP 3: Preserve the identifier and its HttpOnly, Secure, host-only scope.
  response.cookies.set("installation_id", installation.data, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: SERVER_CONFIG.cookies.installationMaxAgeSeconds,
  });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = {
  matcher: [
    "/api/:path*",
    // NOTE: API paths remain included even when their final segment contains a dot.
    "/((?!api(?:/|$)|_next(?:/|$)|.*\\.[^/]+$).*)",
  ],
};
