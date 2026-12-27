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
 * Resolve a Google credential without trusting client profile fields.
 * 1. Verify the signature, issuer, lifetime, audience and verified email.
 * 2. Prefer the stable Google subject over a potentially changed email.
 * 3. Require the existing password and recheck its hash before linking.
 * 4. Create a new profile, email and provider together, without a password.
 * 5. Reject concurrent ownership conflicts without merging accounts.
 */
export async function authenticateGoogle(token: string, password?: string) {
  // STEP 1: Do not pass an empty audience or log verifier errors containing the token.
  const audience = process.env.GOOGLE_WEB_CLIENT_ID?.trim();
  if (!audience) return errorResponse(ERRORS.GOOGLE_UNAVAILABLE);
  const ticket = await verifier.verifyIdToken({ idToken: token, audience }).catch(() => null);
  const claims = ticket?.getPayload();
  const email = emailSchema.safeParse(claims?.email);
  if (!claims?.sub || claims.sub.length > 255 || claims.email_verified !== true || !email.success) {
    return errorResponse(ERRORS.GOOGLE_INVALID);
  }

  // STEP 2: A changed Google email must never redirect a linked login to someone else.
  const sql = getDb();
  const [linked] = await sql`
    SELECT user_id FROM user_providers WHERE provider = 'google' AND provider_user_id = ${claims.sub}
  `;
  if (linked) return { id: String(linked.user_id) };
  const [account] = await sql`
    SELECT e.user_id, p.password_hash, g.id AS provider_id
    FROM user_emails e
    LEFT JOIN user_passwords p ON p.user_id = e.user_id
    LEFT JOIN user_providers g ON g.user_id = e.user_id AND g.provider = 'google'
    WHERE e.email = ${email.data}
  `;
  try {
    // STEP 3: Never accept a user ID or matching email as proof of the existing account.
    if (account) {
      if (account.provider_id || !account.password_hash) return errorResponse(ERRORS.GOOGLE_CONFLICT);
      if (!password) return Response.json({
        code: ERRORS.GOOGLE_LINK_REQUIRED.code, email: email.data,
      }, { status: 409, headers: { "Cache-Control": "no-store" } });
      const result = await checkRateLimit("login", { value: email.data }, async () => {
        if (!await verifyValue(password, account.password_hash)) return null;
        const [row] = await sql`
          INSERT INTO user_providers (id, user_id, provider, provider_user_id)
          SELECT ${randomUUID()}, e.user_id, 'google', ${claims.sub}
          FROM user_emails e JOIN user_passwords p ON p.user_id = e.user_id
          WHERE e.email = ${email.data} AND e.user_id = ${account.user_id}
            AND p.password_hash = ${account.password_hash}
          FOR UPDATE OF e, p
          RETURNING user_id
        `;
        return row ? { id: String(row.user_id) } : null;
      });
      return result ?? errorResponse(ERRORS.AUTH_INVALID_CREDENTIALS);
    }

    // STEP 4: A stale linking submission cannot silently become a new account.
    if (password) return errorResponse(ERRORS.GOOGLE_CONFLICT);
    const id = randomUUID();
    const first = (claims.given_name?.trim() || claims.name?.trim() || email.data.split("@")[0]).slice(0, 80);
    const last = claims.family_name?.trim().slice(0, 80) || "";
    await sql`
      WITH account AS (
        INSERT INTO users (id, first_name, last_name) VALUES (${id}, ${first}, ${last}) RETURNING id
      ), contact AS (
        INSERT INTO user_emails (id, user_id, email)
        SELECT ${randomUUID()}, id, ${email.data} FROM account RETURNING user_id
      )
      INSERT INTO user_providers (id, user_id, provider, provider_user_id)
      SELECT ${randomUUID()}, user_id, 'google', ${claims.sub} FROM contact
    `;
    return { id };
  } catch (error) {
    // STEP 5: Unique constraints arbitrate races across installations.
    if (error instanceof Error && "code" in error && error.code === "23505") {
      return errorResponse(ERRORS.GOOGLE_CONFLICT);
    }
    throw error;
  }
}
