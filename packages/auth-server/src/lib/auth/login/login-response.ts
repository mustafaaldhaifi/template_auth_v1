import type { LoginResponse } from "@mustafaaldhaifi/auth-types";
import { SERVER_CONFIG } from "../../config/constants";
import { NextResponse } from "next/server";
import { ERRORS } from "../errors/codes";
import { errorResponse } from "../errors/requests";
import type { issueSession } from "../sessions/session";

type LoginTokens = NonNullable<Awaited<ReturnType<typeof issueSession>>>;
type LoginDevice = { installationId: string; browser: boolean; generated: boolean };

export function sessionFailureResponse(restoring: boolean) {
  return errorResponse(restoring ? ERRORS.ACCOUNT_DISABLED : ERRORS.DEVICE_INSTALLATION_INVALID);
}

/**
 * Deliver a session using the platform's existing credential transport.
 * 1. Return tokens and the installation ID directly to native clients.
 * 2. For browsers, set a new installation cookie only when needed and keep tokens in HttpOnly cookies.
 */
export function buildLoginResponse(tokens: LoginTokens, { installationId, browser, generated }: LoginDevice) {
  // STEP 1: Prevent caching on both platforms.
  const headers = { "Cache-Control": "no-store" };
  if (!browser) {
    return NextResponse.json<LoginResponse>({
      access_token: tokens.accessToken,
      ...tokens.metadata,
      installation_id: installationId,
      refresh_token: tokens.refreshToken,
    }, { headers });
  }

  // STEP 2: Only session metadata and the installation ID belong in the browser payload.
  const response = NextResponse.json<LoginResponse>({ installationId, success: true, ...tokens.metadata }, { headers });
  const cookie = { httpOnly: true, secure: true, sameSite: "strict" } as const;
  if (generated) {
    response.cookies.set("installation_id", installationId, {
      ...cookie, sameSite: "lax", path: "/", maxAge: SERVER_CONFIG.cookies.installationMaxAgeSeconds,
    });
  }
  response.cookies.set("access_token", tokens.accessToken, {
    // NOTE: Retain the expired JWT for refresh verification. Its signed exp still limits API access.
    ...cookie, path: "/api", maxAge: tokens.refreshSeconds,
  });
  response.cookies.set("session", tokens.refreshToken, {
    ...cookie, path: "/api/refresh-token", maxAge: tokens.refreshSeconds,
  });
  return response;
}
