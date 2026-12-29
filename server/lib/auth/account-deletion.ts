import type { DeleteResponse, AuthErrorResponse } from "@musta/auth-types";
import { AUTH_FEATURES } from "../../../shared/auth-features";
import { SERVER_CONFIG } from "../config/constants";
import { NextResponse } from "next/server";
import { getDb } from "../db/neon/db";
import { checkRateLimit } from "../security/rate-limiter";
import { verifyValue } from "./crypto/cryptoms";
import { ERRORS } from "./errors/codes";
import { errorResponse } from "./errors/requests";
import { verifyGoogle } from "./google";

// NOTE: Keep PostgreSQL microseconds so a confirmation applies to exactly one deletion.
const deadline = (sql: ReturnType<typeof getDb>) => sql`to_char((deletion_requested_at + ${SERVER_CONFIG.account.restorationHours}::int * interval '1 hour') AT TIME ZONE 'UTC',
  'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

/**
 * Offer restoration only after the login credential has been verified.
 * 1. Check the fixed deadline against the database clock.
 * 2. Return the exact confirmation value without issuing credentials.
 */
export async function restorationPrompt(userId: string) {
  // STEP 1: At the deadline the account is permanently disabled.
  const sql = getDb();
  const [row] = await sql`
    SELECT ${deadline(sql)} AS restore_before FROM users
    WHERE id = ${userId} AND deletion_requested_at + ${SERVER_CONFIG.account.restorationHours}::int * interval '1 hour' > clock_timestamp()
  `;
  if (!row) return errorResponse(ERRORS.ACCOUNT_DISABLED);

  // STEP 2: Login must be repeated with explicit confirmation.
  const { code, status } = ERRORS.ACCOUNT_RESTORE_REQUIRED;
  return Response.json({ code, restore_before: row.restore_before } satisfies AuthErrorResponse,
    { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * Disable the signed-in account without releasing any of its identifiers.
 * 1. Require the current password or the linked Google subject for passwordless users.
 * 2. Lock the account and recheck the credential snapshot and live session.
 * 3. Set the timestamp once, revoke all sessions and invalidate pending codes atomically.
 * 4. Report a deadline only when restoration is enabled and clear browser credentials.
 */
export async function deleteAccount(
  owner: { userId: string; sessionId: string },
  input: { password?: string; id_token?: string },
  browser: boolean,
) {
  // STEP 1: Never auto-link a new provider during deletion.
  const sql = getDb();
  const { userId, sessionId } = owner;
  const [account] = await sql`
    SELECT p.password_hash, g.provider_user_id FROM users u
    LEFT JOIN user_passwords p ON p.user_id = u.id
    LEFT JOIN user_providers g ON g.user_id = u.id AND g.provider = 'google'
    WHERE u.id = ${userId} AND u.deletion_requested_at IS NULL
  `;
  if (!account) return errorResponse(ERRORS.AUTH_SESSION_INVALID);
  if (account.password_hash) {
    const password = input.password;
    if (!password || input.id_token) return errorResponse(ERRORS.AUTH_INVALID_CREDENTIALS);
    const verified = await checkRateLimit("login", { value: userId }, async () =>
      await verifyValue(password, account.password_hash) || null);
    if (verified instanceof Response) return verified;
    if (!verified) return errorResponse(ERRORS.AUTH_INVALID_CREDENTIALS);
  } else {
    if (!input.id_token || input.password || !account.provider_user_id) return errorResponse(ERRORS.GOOGLE_INVALID);
    const identity = await verifyGoogle(input.id_token);
    if (identity instanceof Response) return identity;
    if (identity.claims.sub !== account.provider_user_id) return errorResponse(ERRORS.GOOGLE_INVALID);
  }

  // STEP 2: Serialize with password reset, session creation and other deletion attempts.
  const [, , rows] = await sql.transaction([
    sql`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`,
    sql`SELECT id FROM auth_sessions WHERE id = ${sessionId} AND user_id = ${userId} FOR UPDATE`,
    // STEP 3: Each invalidation depends on the same successful account update.
    sql`WITH disabled AS (
      UPDATE users SET deletion_requested_at = clock_timestamp()
      WHERE id = ${userId} AND deletion_requested_at IS NULL
        AND EXISTS (SELECT 1 FROM auth_sessions WHERE user_id = ${userId} AND id = ${sessionId}
                    AND revoked_at IS NULL AND expires_at > clock_timestamp())
        AND (SELECT password_hash FROM user_passwords WHERE user_id = ${userId})
          IS NOT DISTINCT FROM ${account.password_hash}::text
        AND (${account.password_hash !== null} OR EXISTS (
          SELECT 1 FROM user_providers WHERE user_id = ${userId} AND provider = 'google'
            AND provider_user_id = ${account.provider_user_id}
        ))
      RETURNING id, ${deadline(sql)} AS restore_before
    ), revoked AS (
      UPDATE auth_sessions SET revoked_at = clock_timestamp()
      WHERE user_id IN (SELECT id FROM disabled) AND revoked_at IS NULL
    ), invalidated AS (
      UPDATE sent_codes SET used = true, updated_at = clock_timestamp() AT TIME ZONE 'UTC'
      WHERE NOT used AND type IN ('forgot-password', 'add-phone')
        AND payload->>'user_id' IN (SELECT id::text FROM disabled)
    )
    SELECT restore_before FROM disabled`,
  ]);
  if (!rows.length) return errorResponse(ERRORS.AUTH_SESSION_INVALID);

  // STEP 4: Return the applicable deadline and expire cookies on their original paths.
  const response = NextResponse.json<DeleteResponse>({ success: true, restore_before: AUTH_FEATURES.accountRestoration ? rows[0].restore_before : null },
    { headers: { "Cache-Control": "no-store" } });
  if (browser) {
    const options = { httpOnly: true, secure: true, sameSite: "strict", maxAge: 0 } as const;
    response.cookies.set("access_token", "", { ...options, path: "/api" });
    response.cookies.set("session", "", { ...options, path: "/api/refresh-token" });
  }
  return response;
}
