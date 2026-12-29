import { normalizeUsername } from "@mustafaaldhaifi/auth-config";
import type { GooglePreview, SuccessResponse, AuthErrorResponse } from "@mustafaaldhaifi/auth-types";
import { AUTH_FEATURES } from "../../features";
import { SERVER_CONFIG } from "../config/constants";
import { randomUUID } from "node:crypto";
import { OAuth2Client } from "google-auth-library";
import { getDb } from "../db/neon/db";
import { checkRateLimit } from "../security/rate-limiter";
import { verifyValue } from "./crypto/cryptoms";
import { ERRORS } from "./errors/codes";
import { errorResponse } from "./errors/requests";
import { emailSchema } from "./validate/request";

const verifier = new OAuth2Client();

/**
 * Accept identity fields only from a verified Google ticket.
 * 1. Require a configured audience and verify the signed token.
 * 2. Reject missing subjects and unverified or invalid emails.
 */
export async function verifyGoogle(token: string) {
  // STEP 1: Never log verifier exceptions that may include the credential.
  const audience = process.env.GOOGLE_WEB_CLIENT_ID?.trim();
  if (!audience) return errorResponse(ERRORS.GOOGLE_UNAVAILABLE);
  const ticket = await verifier.verifyIdToken({ idToken: token, audience }).catch(() => null);

  // STEP 2: Normalize the verified address before comparing account ownership.
  const claims = ticket?.getPayload();
  const email = emailSchema.safeParse(claims?.email);
  if (!claims?.sub || claims.sub.length > SERVER_CONFIG.validation.googleSubjectMaxLength || claims.email_verified !== true || !email.success) {
    return errorResponse(ERRORS.GOOGLE_INVALID);
  }

  return { claims, email: email.data };
}

/**
 * Resolve a Google login without trusting client profile fields.
 * 1. Verify the signature, issuer, lifetime, audience and verified email.
 * 2. Match by subject, preserving disabled identities and rejecting unlinked restores.
 * 3. Require the existing password and recheck its hash before linking.
 * 4. Enforce registration and username policy only for new accounts, then create all rows together.
 * 5. Reject concurrent ownership conflicts without merging accounts.
 */
export async function authenticateGoogle(token: string, password?: string, restoring = false, requestedUsername?: string) {
  // STEP 1: Reverify the token even on a password confirmation.
  const identity = await verifyGoogle(token);
  if (identity instanceof Response) return identity;
  const { claims, email } = identity;

  // STEP 2: A changed Google email must never redirect a linked login to someone else.
  const sql = getDb();
  const [linked] = await sql`
    SELECT g.user_id, g.provider_email, u.deletion_requested_at IS NOT NULL AS disabled
    FROM user_providers g JOIN users u ON u.id = g.user_id
    WHERE g.provider = 'google' AND g.provider_user_id = ${claims.sub}
  `;
  if (linked) {
    if (linked.disabled || restoring) return { id: String(linked.user_id), disabled: Boolean(linked.disabled) };
    if (linked.provider_email !== email) {
      await sql.transaction([
        sql`SELECT pg_advisory_xact_lock(hashtextextended(${email}, 0))`,
        sql`SELECT id FROM users WHERE id = ${linked.user_id} FOR UPDATE`,
        sql`UPDATE user_providers SET provider_email = ${email}
            WHERE provider = 'google' AND provider_user_id = ${claims.sub} AND user_id = ${linked.user_id}
              AND EXISTS (SELECT 1 FROM users WHERE id = ${linked.user_id} AND deletion_requested_at IS NULL)
              AND NOT EXISTS (SELECT 1 FROM user_emails WHERE email = ${email} AND user_id <> ${linked.user_id})
              AND NOT EXISTS (SELECT 1 FROM user_providers WHERE lower(provider_email) = ${email} AND user_id <> ${linked.user_id})`,
      ]);
    }
    return { id: String(linked.user_id), disabled: false };
  }
  if (restoring) return errorResponse(ERRORS.AUTH_INVALID_CREDENTIALS);
  const [reserved] = await sql`SELECT 1 FROM user_providers WHERE lower(provider_email) = ${email} LIMIT 1`;
  if (reserved) return errorResponse(ERRORS.GOOGLE_CONFLICT);
  const [account] = await sql`
    SELECT e.user_id, p.password_hash, g.id AS provider_id, u.deletion_requested_at IS NOT NULL AS disabled
    FROM user_emails e JOIN users u ON u.id = e.user_id
    LEFT JOIN user_passwords p ON p.user_id = e.user_id
    LEFT JOIN user_providers g ON g.user_id = e.user_id AND g.provider = 'google'
    WHERE e.email = ${email}
  `;
  try {
    // STEP 3: Never accept a user ID or matching email as proof of the existing account.
    if (account) {
      if (account.disabled || account.provider_id || !account.password_hash) return errorResponse(ERRORS.GOOGLE_CONFLICT);
      if (!password) return Response.json({
        code: ERRORS.GOOGLE_LINK_REQUIRED.code, email,
      } satisfies AuthErrorResponse, { status: 409, headers: { "Cache-Control": "no-store" } });
      const result = await checkRateLimit("login", { value: AUTH_FEATURES.usernameLogin ? "account:" + account.user_id : email }, async () => {
        if (!await verifyValue(password, account.password_hash)) return null;
        const [row] = await sql`
          INSERT INTO user_providers (id, user_id, provider, provider_user_id, provider_email)
          SELECT ${randomUUID()}, e.user_id, 'google', ${claims.sub}, ${email}
          FROM user_emails e JOIN user_passwords p ON p.user_id = e.user_id
          JOIN users u ON u.id = e.user_id AND u.deletion_requested_at IS NULL
          WHERE e.email = ${email} AND e.user_id = ${account.user_id}
            AND p.password_hash = ${account.password_hash}
          FOR UPDATE OF u, e, p
          RETURNING user_id
        `;
        return row ? { id: String(row.user_id), disabled: false } : null;
      });
      return result ?? errorResponse(ERRORS.AUTH_INVALID_CREDENTIALS);
    }

    // STEP 4: A stale linking submission cannot silently become a new account.
    if (password) return errorResponse(ERRORS.GOOGLE_CONFLICT);
    if (!AUTH_FEATURES.registration) return errorResponse(ERRORS.FEATURE_DISABLED);
    if (requestedUsername !== undefined && !AUTH_FEATURES.usernameLogin) return errorResponse(ERRORS.FEATURE_DISABLED);
    if (!requestedUsername && AUTH_FEATURES.usernameRequired) return errorResponse(ERRORS.USERNAME_REQUIRED);
    const username = requestedUsername && normalizeUsername(requestedUsername);
    if (requestedUsername !== undefined && !username) return errorResponse(ERRORS.USERNAME_INVALID);
    const id = randomUUID();
    const first = (claims.given_name?.trim() || claims.name?.trim() || email.split("@")[0]).slice(0, SERVER_CONFIG.validation.nameMaxLength);
    const last = claims.family_name?.trim().slice(0, SERVER_CONFIG.validation.nameMaxLength) || "";
    const insert = username
      ? sql`INSERT INTO users (id, first_name, last_name, username, username_changed_at)
            SELECT ${id}, ${first}, ${last}, ${username}, now()`
      : sql`INSERT INTO users (id, first_name, last_name) SELECT ${id}, ${first}, ${last}`;
    const [, created] = await sql.transaction([
      sql`SELECT pg_advisory_xact_lock(hashtextextended(${email}, 0))`,
      sql`WITH account AS (
        ${insert}
        WHERE NOT EXISTS (SELECT 1 FROM user_providers WHERE lower(provider_email) = ${email}) RETURNING id
      ), contact AS (
        INSERT INTO user_emails (id, user_id, email)
        SELECT ${randomUUID()}, id, ${email} FROM account RETURNING user_id
      )
      INSERT INTO user_providers (id, user_id, provider, provider_user_id, provider_email)
      SELECT ${randomUUID()}, user_id, 'google', ${claims.sub}, ${email} FROM contact RETURNING user_id`,
    ]);
    if (!created.length) return errorResponse(ERRORS.GOOGLE_CONFLICT);
    return { id, disabled: false };
  } catch (error) {
    // STEP 5: Unique constraints arbitrate races across installations.
    if (error instanceof Error && "code" in error && error.code === "23505") {
      if ("constraint" in error && error.constraint === "users_username_key") return errorResponse(ERRORS.USERNAME_TAKEN);
      return errorResponse(ERRORS.GOOGLE_CONFLICT);
    }
    throw error;
  }
}

/**
 * Attach a verified Google identity to the current session owner.
 * 1. Verify the Google token on both selection and confirmation.
 * 2. Reject conflicting contacts or return the verified email for review.
 * 3. Rate-limit password confirmation and serialize competing email claims.
 * 4. Accept only a new link and translate unique constraint conflicts.
 */
export async function linkGoogle(userId: string, sessionId: string, token: string, password?: string) {
  // STEP 1: The selected Google email can differ from the primary email.
  const identity = await verifyGoogle(token);
  if (identity instanceof Response) return identity;
  const { claims, email } = identity;

  // STEP 2: Check both Google subject and email ownership before requesting a password.
  const sql = getDb();
  const available = sql`
    NOT EXISTS (SELECT 1 FROM user_emails WHERE lower(email) = ${email} AND user_id <> ${userId})
    AND NOT EXISTS (
      SELECT 1 FROM user_providers
      WHERE (provider = 'google' AND (user_id = ${userId} OR provider_user_id = ${claims.sub}))
         OR (lower(provider_email) = ${email} AND user_id <> ${userId})
    )`;
  const [account] = await sql`
    SELECT p.password_hash, COALESCE(
      (SELECT email FROM user_emails WHERE user_id = p.user_id ORDER BY created_at, id LIMIT 1),
      (SELECT phone FROM user_phones WHERE user_id = p.user_id ORDER BY created_at, id LIMIT 1)
    ) AS contact
    FROM user_passwords p WHERE p.user_id = ${userId} AND ${available}
  `;
  if (!account) return errorResponse(ERRORS.GOOGLE_CONFLICT);
  if (!password) return Response.json({ google_email: email } satisfies GooglePreview, { headers: { "Cache-Control": "no-store" } });

  // STEP 3: Recheck the password snapshot and live session after acquiring the email lock.
  try {
    const result = await checkRateLimit("login", { value: AUTH_FEATURES.usernameLogin ? "account:" + userId : account.contact || userId }, async () => {
      if (!await verifyValue(password, account.password_hash)) return null;
      const [, rows] = await sql.transaction([
        sql`SELECT pg_advisory_xact_lock(hashtextextended(${email}, 0))`,
        sql`INSERT INTO user_providers (id, user_id, provider, provider_user_id, provider_email)
            SELECT ${randomUUID()}, p.user_id, 'google', ${claims.sub}, ${email}
            FROM user_passwords p JOIN auth_sessions s ON s.user_id = p.user_id
            WHERE p.user_id = ${userId} AND p.password_hash = ${account.password_hash}
              AND s.id = ${sessionId} AND s.revoked_at IS NULL AND s.expires_at > now()
              AND ${available}
            FOR UPDATE OF p, s RETURNING user_id`,
      ]);
      return rows.length === 1 ? true : errorResponse(ERRORS.GOOGLE_CONFLICT);
    });
    // STEP 4: A failed confirmation never changes the primary email or issues a new session.
    if (result instanceof Response) return result;
    return result ? Response.json({ success: true } satisfies SuccessResponse) : errorResponse(ERRORS.AUTH_INVALID_CREDENTIALS);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "23505") {
      return errorResponse(ERRORS.GOOGLE_CONFLICT);
    }
    throw error;
  }
}
