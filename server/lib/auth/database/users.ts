import { randomUUID } from "node:crypto";
import { getDb } from "../../db/neon/db";
import type { SentCodeRow } from "./sent_codes";

type RecoveryAttempt = {
  id: string;
  user_id: string;
  identifier: string;
  device_id: number;
  hash_code: string;
};

export class Users_T_MS {
  /** Bind the recovery payload to the current email owner and requesting device. */
  static async readRecovery(id: string, email: string, installationId: string, platform: number) {
    const sql = getDb();
    const [attempt] = await sql`
      SELECT c.id, e.user_id, c.identifier, c.device_id, c.hash_code
      FROM sent_codes c
      JOIN user_emails e ON e.email = c.identifier AND e.user_id::text = c.payload->>'user_id'
      JOIN devices d ON d.id = c.device_id
      WHERE c.id = ${id} AND c.identifier = ${email} AND c.type = 'forgot-password'
        AND d.intallation_id = ${installationId} AND d.platform_id = ${platform}
        AND NOT c.used AND c.expire_after > (clock_timestamp() AT TIME ZONE 'UTC')
    `;
    return (attempt as RecoveryAttempt | undefined) ?? null;
  }

  /**
   * Commit password replacement and account-wide invalidation together.
   * 1. Serialize competing resets for the same password row.
   * 2. Recheck the verified snapshot and email ownership after acquiring the lock.
   * 3. Revoke sessions and consume all recovery codes only for the changed account.
   */
  static async completeRecovery(attempt: RecoveryAttempt, passwordHash: string): Promise<boolean> {
    const sql = getDb();
    const [, rows] = await sql.transaction([
      // STEP 1: The next statement gets a fresh snapshot after any competing reset.
      sql`SELECT user_id FROM user_passwords WHERE user_id = ${attempt.user_id} FOR UPDATE`,
      // STEP 2: Lock the code and email before changing the password.
      sql`
        WITH verified AS (
          SELECT e.user_id FROM sent_codes c
          JOIN user_emails e ON e.email = c.identifier AND e.user_id::text = c.payload->>'user_id'
          WHERE e.user_id = ${attempt.user_id} AND c.id = ${attempt.id}
            AND c.identifier = ${attempt.identifier} AND c.device_id = ${attempt.device_id}
            AND c.hash_code = ${attempt.hash_code} AND c.type = 'forgot-password'
            AND NOT c.used AND c.expire_after > (clock_timestamp() AT TIME ZONE 'UTC')
          FOR UPDATE OF c, e
        ), changed AS (
          UPDATE user_passwords SET password_hash = ${passwordHash}
          WHERE user_id IN (SELECT user_id FROM verified)
          RETURNING user_id
        ),
        /* STEP 3: Both invalidations depend on the successful password update. */
        revoked AS (
          UPDATE auth_sessions SET revoked_at = clock_timestamp()
          WHERE user_id IN (SELECT user_id FROM changed) AND revoked_at IS NULL
        ), consumed AS (
          UPDATE sent_codes SET used = true, payload = NULL, updated_at = clock_timestamp() AT TIME ZONE 'UTC'
          WHERE type = 'forgot-password' AND NOT used
            AND payload->>'user_id' IN (SELECT user_id::text FROM changed)
        )
        SELECT 1 FROM changed
      `,
    ]);
    return rows.length === 1;
  }

  /** Return the signup email and public profile fields for the authenticated account. */
  static async readProfile(userId: string) {
    const sql = getDb();
    const [profile] = await sql`
      SELECT u.id, u.first_name, u.last_name, e.email
      FROM users u
      LEFT JOIN user_emails e ON e.user_id = u.id
      WHERE u.id = ${userId}
      ORDER BY e.created_at, e.id
      LIMIT 1
    `;
    return profile ?? null;
  }

  /**
   * Completes an email signup in one atomic PostgreSQL statement.
   * 1. Allocate the account and email IDs.
   * 2. Claim the verified snapshot and insert account rows only if the claim succeeds.
   * 3. Distinguish an email conflict from other database failures.
   */
  static async completeSignup(
    code: SentCodeRow,
    payload: { first_name: string; last_name: string; password_hash: string },
  ): Promise<"CREATED" | "INVALID_CODE" | "EMAIL_REGISTERED"> {
    // STEP 1: Generate IDs independently of the verification record.
    const sql = getDb();
    const userId = randomUUID();
    const emailId = randomUUID();

    // STEP 2: Recheck the verified hash, payload, and expiry after scrypt.
    try {
      const rows = await sql`
        WITH claimed AS (
          UPDATE sent_codes
          SET used = true, payload = NULL, updated_at = clock_timestamp() AT TIME ZONE 'UTC'
          WHERE id = ${code.id} AND identifier = ${code.identifier}
            AND device_id = ${code.device_id} AND type = 'signup'
            AND hash_code = ${code.hash_code} AND NOT used
            AND expire_after > (clock_timestamp() AT TIME ZONE 'UTC')
            AND payload::jsonb = ${JSON.stringify(code.payload)}::jsonb
          RETURNING identifier
        ), account AS (
          INSERT INTO users (id, first_name, last_name)
          SELECT ${userId}, ${payload.first_name}, ${payload.last_name} FROM claimed
          RETURNING id
        ), email AS (
          INSERT INTO user_emails (id, user_id, email)
          SELECT ${emailId}, account.id, claimed.identifier FROM account CROSS JOIN claimed
          RETURNING user_id
        )
        INSERT INTO user_passwords (user_id, password_hash)
        SELECT user_id, ${payload.password_hash} FROM email
        RETURNING 1
      `;
      return rows.length === 1 ? "CREATED" : "INVALID_CODE";
    } catch (error) {
      // STEP 3: PostgreSQL rolls back the claim and all inserts on a duplicate email.
      if (error instanceof Error && "code" in error && error.code === "23505" &&
          "constraint" in error && error.constraint === "user_emails_email_key") {
        return "EMAIL_REGISTERED";
      }
      throw error;
    }
  }
}
