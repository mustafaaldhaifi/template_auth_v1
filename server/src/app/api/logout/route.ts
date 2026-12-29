import type { SuccessResponse } from "@musta/auth-types";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { AuthSessions_T_MS } from "../../../../lib/auth/database/auth_sessions";
import { ERRORS } from "../../../../lib/auth/errors/codes";
import { errorResponse } from "../../../../lib/auth/errors/requests";
import { checkJWT } from "../../../../lib/auth/jwt/jwtms";
import { readRequestContext } from "../../../../lib/auth/request/read-request-context";
import { platformSchema } from "../../../../lib/auth/validate/request";

const logoutSchema = z.object({ platform_id: platformSchema });

export type RequestBody = z.input<typeof logoutSchema>;

/**
 * End only the session identified by the signed access token.
 * 1. Validate the platform, installation and browser origin.
 * 2. Stop on key outages or revoke the verified session, including after JWT expiry.
 * 3. Expire browser credentials at their original paths, keeping the installation.
 * 4. Leave credentials available for retry if a dependency fails.
 */
export async function POST(request: NextRequest): Promise<Response> {
  try {
    // STEP 1: A repeat browser logout may have no credentials left.
    const cookie = request.cookies.get("access_token")?.value;
    const bearer = /^Bearer (\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
    const context = await readRequestContext(request, logoutSchema, {
      allowNewInstallation: !cookie && !bearer,
    });
    if (context instanceof Response) return context;
    const { browser } = context;

    // STEP 2: checkJWT verifies signature and installation before reporting expiration.
    const token = browser ? cookie : bearer;
    if (!browser && !token) return errorResponse(ERRORS.AUTH_TOKEN_REQUIRED);
    if (token) {
      const claims = await checkJWT(token, context.installationId);
      if (claims.error === "key_unavailable") return errorResponse(ERRORS.SYSTEM_SESSION_UNAVAILABLE);
      if (claims.error === "invalid") return errorResponse(ERRORS.AUTH_TOKEN_INVALID);
      if (claims.error === "installation_mismatch") return errorResponse(ERRORS.AUTH_TOKEN_DEVICE_MISMATCH);
      await AuthSessions_T_MS.revoke(claims.session_id);
    }

    // STEP 3: The refresh cookie can be cleared even though its path excludes this route.
    const response = NextResponse.json({ success: true } satisfies SuccessResponse, { headers: { "Cache-Control": "no-store" } });
    if (browser) {
      const options = { httpOnly: true, secure: true, sameSite: "strict", maxAge: 0 } as const;
      response.cookies.set("access_token", "", { ...options, path: "/api" });
      response.cookies.set("session", "", { ...options, path: "/api/refresh-token" });
    }
    return response;
  } catch {
    // STEP 4: Never expose credentials or database errors.
    return errorResponse(ERRORS.SYSTEM_SESSION_UNAVAILABLE);
  }
}
