import { normalizeUsername } from "@mustafaaldhaifi/auth-config";
import { AUTH_FEATURES } from "../../../features";
import type { Profile } from "@mustafaaldhaifi/auth-types";
import { phoneInbox } from "../delivery/phone-code-sender";
import { randomUUID } from "node:crypto";
import { getDb } from "../../db/neon/db";
import type { SentCodeRow } from "./sent_codes";

export function isUsernameConflict(error: unknown) {
  return error instanceof Error && "code" in error && error.code === "23505" &&
    "constraint" in error && error.constraint === "users_username_key";
}

type RecoveryAttempt = {
  id: string;
  user_id: string;
  identifier: string;
  device_id: number;
  hash_code: string;
};

/** Use the same ownership check when reading and atomically consuming a reset. */
function recoveryOwner(sql: ReturnType<typeof getDb>, identifier: string) {
  return /^\+\d+$/.test(identifier)
    ? sql`JOIN user_phones e ON e.phone = c.identifier AND e.user_id::text = c.payload->>'user_id'
          JOIN sent_codes signup ON signup.id = e.id AND signup.identifier = e.phone
            AND signup.type = 'signup' AND signup.used AND signup.payload->>'phone_inbox' = ${phoneInbox}
            AND signup.payload->>'user_id' = e.user_id::text`
    : sql`JOIN user_emails e ON e.email = c.identifier AND e.user_id::text = c.payload->>'user_id'`;
}

export class Users_T_MS {
  /** Bind the recovery payload to the current contact owner and requesting device. */
  static async readRecovery(id: string, identifier: string, installationId: string, platform: number) {
    const sql = getDb();
    const [attempt] = await sql`
      SELECT c.id, e.user_id, c.identifier, c.device_id, c.hash_code
      FROM sent_codes c
      ${recoveryOwner(sql, identifier)}
      JOIN users u ON u.id = e.user_id AND u.deletion_requested_at IS NULL
      JOIN devices d ON d.id = c.device_id
      WHERE c.id = ${id} AND c.identifier = ${identifier} AND c.type = 'forgot-password'
        AND d.intallation_id = ${installationId} AND d.platform_id = ${platform}
        AND NOT c.used AND c.expire_after > (clock_timestamp() AT TIME ZONE 'UTC')
    `;
    return (attempt as RecoveryAttempt | undefined) ?? null;
  }

  /**
   * Commit password replacement and account-wide invalidation together.
   * 1. Serialize resets on the account even when it has no password yet.
   * 2. Recheck account status, the verified snapshot and ownership after acquiring the lock.
   * 3. Revoke sessions and consume all recovery codes only for the changed account.
   */
  static async completeRecovery(attempt: RecoveryAttempt, passwordHash: string): Promise<boolean> {
    const sql = getDb();
    const [, rows] = await sql.transaction([
      // STEP 1: The next statement gets a fresh snapshot after any competing reset.
      sql`SELECT id FROM users WHERE id = ${attempt.user_id} FOR UPDATE`,
      // STEP 2: Lock the code and contact before changing the password.
      sql`
        WITH verified AS (
          SELECT e.user_id FROM sent_codes c
          ${recoveryOwner(sql, attempt.identifier)}
          JOIN users u ON u.id = e.user_id AND u.deletion_requested_at IS NULL
          WHERE e.user_id = ${attempt.user_id} AND c.id = ${attempt.id}
            AND c.identifier = ${attempt.identifier} AND c.device_id = ${attempt.device_id}
            AND c.hash_code = ${attempt.hash_code} AND c.type = 'forgot-password'
            AND NOT c.used AND c.expire_after > (clock_timestamp() AT TIME ZONE 'UTC')
          FOR UPDATE OF c, e
        ), changed AS (
          INSERT INTO user_passwords (user_id, password_hash)
          SELECT user_id, ${passwordHash} FROM verified
          ON CONFLICT (user_id) DO UPDATE SET password_hash = EXCLUDED.password_hash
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

  static async isUsernameTaken(username: string) {
    const sql = getDb();
    const rows = await sql`SELECT 1 FROM users WHERE username = ${username} LIMIT 1`;
    return rows.length !== 0;
  }

  /**
   * Claim or change the authenticated owner's username.
   * 1. Apply change permissions and the cooldown in the write itself.
   * 2. Translate only the username constraint into a public conflict.
   */
  static async setUsername(userId: string, username: string) {
    // STEP 1: Concurrent updates must recheck the current row after waiting for a lock.
    const sql = getDb();
    try {
      const rows = await sql`
        UPDATE users SET username = ${username}, username_changed_at = now(),
          updated_at = now() AT TIME ZONE 'UTC'
        WHERE id = ${userId} AND deletion_requested_at IS NULL AND (
          username IS NULL OR (
            ${AUTH_FEATURES.usernameChange}::boolean AND username <> ${username}
            AND (username_changed_at IS NULL OR
              username_changed_at + make_interval(days => ${AUTH_FEATURES.usernameChangeDays}::int) <= now())
          )
        ) RETURNING id`;
      return rows.length ? "SAVED" : "USERNAME_COOLDOWN";
    } catch (error) {
      // STEP 2: The unique constraint also covers concurrent registration.
      if (isUsernameConflict(error)) return "USERNAME_TAKEN";
      throw error;
    }
  }

  /** Read the earliest contacts and sign-in methods without exposing credentials or provider IDs. */
  static async readProfile(userId: string) {
    const sql = getDb();
    // NOTE: Disabled installations can continue running before migration 0003.
    const usernameFields = AUTH_FEATURES.usernameLogin
      ? sql`u.username, u.username_changed_at + make_interval(days => ${AUTH_FEATURES.usernameChangeDays}::int) AS username_change_after,`
      : sql``;
    const [profile] = await sql`
      SELECT u.id, u.first_name, u.last_name, ${usernameFields}
        (SELECT email FROM user_emails WHERE user_id = u.id ORDER BY created_at, id LIMIT 1) AS email,
        (SELECT phone FROM user_phones WHERE user_id = u.id ORDER BY created_at, id LIMIT 1) AS phone,
        (SELECT provider_email FROM user_providers WHERE user_id = u.id AND provider = 'google') AS google_email,
        EXISTS (SELECT 1 FROM user_passwords WHERE user_id = u.id) AS has_password,
        COALESCE((SELECT json_agg(provider ORDER BY provider) FROM user_providers WHERE user_id = u.id),
                 '[]'::json) AS providers
      FROM users u
      WHERE u.id = ${userId} AND u.deletion_requested_at IS NULL
    `;
    return (profile as Profile | undefined) ?? null;
  }

  /**
   * Completes signup in one atomic PostgreSQL statement.
   * 1. Check the saved username against current policy and prepare the account and contact.
   * 2. Serialize contact claims, check provider reservations and insert account rows only if the claim succeeds.
   * 3. Distinguish username and contact conflicts from other database failures.
   */
  static async completeSignup(
    code: SentCodeRow,
    payload: { username?: string; first_name: string; last_name: string; password_hash: string },
  ): Promise<"CREATED" | "INVALID_CODE" | "EMAIL_REGISTERED" | "PHONE_REGISTERED" | "USERNAME_TAKEN" | "USERNAME_REQUIRED" | "USERNAME_INVALID"> {
    // STEP 1: Apply current policy even to codes issued before a configuration change.
    const sql = getDb();
    const userId = randomUUID();
    if (!payload.username && AUTH_FEATURES.usernameRequired) return "USERNAME_REQUIRED";
    const username = payload.username;
    if (username !== undefined && (!AUTH_FEATURES.usernameLogin || normalizeUsername(username) !== username)) {
      return "USERNAME_INVALID";
    }
    const accountInsert = username
      ? sql`INSERT INTO users (id, first_name, last_name, username, username_changed_at)
            SELECT ${userId}, ${payload.first_name}, ${payload.last_name}, ${username}, now() FROM claimed`
      : sql`INSERT INTO users (id, first_name, last_name)
            SELECT ${userId}, ${payload.first_name}, ${payload.last_name} FROM claimed`;
    const phone = /^\+\d+$/.test(code.identifier);
    // NOTE: Retain only the delivery binding, never signup credentials, after confirmation.
    const receipt = phone ? JSON.stringify({ phone_inbox: phoneInbox, user_id: userId }) : null;
    const insertContact = phone
      ? sql`INSERT INTO user_phones (id, user_id, phone, verified_at)
            SELECT ${code.id}, account.id, claimed.identifier, clock_timestamp() AT TIME ZONE 'UTC'
            FROM account CROSS JOIN claimed`
      : sql`INSERT INTO user_emails (id, user_id, email)
            SELECT ${randomUUID()}, account.id, claimed.identifier FROM account CROSS JOIN claimed`;

    // STEP 2: Recheck the verified hash, payload, and expiry after scrypt.
    try {
      const [, rows] = await sql.transaction([
        sql`SELECT pg_advisory_xact_lock(hashtextextended(${code.identifier}, 0))`,
        sql`WITH claimed AS (
          UPDATE sent_codes
          SET used = true, payload = ${receipt}::json, updated_at = clock_timestamp() AT TIME ZONE 'UTC'
          WHERE id = ${code.id} AND identifier = ${code.identifier}
            AND device_id = ${code.device_id} AND type = 'signup'
            AND hash_code = ${code.hash_code} AND NOT used
            AND expire_after > (clock_timestamp() AT TIME ZONE 'UTC')
            AND NOT EXISTS (SELECT 1 FROM user_providers WHERE lower(provider_email) = ${code.identifier})
            AND payload::jsonb = ${JSON.stringify(code.payload)}::jsonb
          RETURNING identifier
        ), account AS (
          ${accountInsert}
          RETURNING id
        ), contact AS (
          ${insertContact}
          RETURNING user_id
        )
        INSERT INTO user_passwords (user_id, password_hash)
        SELECT user_id, ${payload.password_hash} FROM contact
        RETURNING 1`,
      ]);
      return rows.length === 1 ? "CREATED" : "INVALID_CODE";
    } catch (error) {
      // STEP 3: PostgreSQL rolls back the claim on duplicate usernames or contacts.
      if (isUsernameConflict(error)) return "USERNAME_TAKEN";
      if (error instanceof Error && "code" in error && error.code === "23505" &&
          "constraint" in error) {
        if (error.constraint === "user_emails_email_key") return "EMAIL_REGISTERED";
        if (error.constraint === "user_phones_phone_e164_key") return "PHONE_REGISTERED";
      }
      throw error;
    }
  }
}
