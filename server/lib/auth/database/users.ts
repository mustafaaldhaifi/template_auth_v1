import { randomUUID } from "node:crypto";
import { getDb } from "../../db/neon/db";
import type { SentCodeRow } from "./sent_codes";

export class Users_T_MS {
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
