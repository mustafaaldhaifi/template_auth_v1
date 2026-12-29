import { randomUUID } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { hashValue, verifyValue } from "../../auth/crypto/cryptoms";

/**
 * Creates a reusable Neon HTTP query function for server-side database calls.
 * 1. Require the connection string from the server environment.
 * 2. Initialize and return the parameterized SQL client.
 */
export function getDb() {
  // STEP 1: Require the configured database URL.
  const databaseUrl = process.env.NEON_DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not configured.");
  }

  // STEP 2: Use Neon's HTTP driver for server-side queries.
  return neon(databaseUrl);
}

/**
 * Reads the users stored in Neon.
 * 1. Get the configured database client.
 * 2. Select the user columns from the users table.
 */
export async function getUsers() {
  // STEP 1: Get the database client.
  const sql = getDb();

  // STEP 2: Read the users table.
  return sql`SELECT id, first_name, last_name, created_at FROM users`;
}

/**
 * Finds a user by email or phone and verifies the supplied password.
 * 1. Read the user and stored password hash through their user ID.
 * 2. Derive and compare the password hash.
 * 3. Return the account state only when the password matches.
 */
export async function getUser(identifier: string, password: string) {
  // STEP 1: Find the user and password hash for this identifier.
  const sql = getDb();
  const contact = /^\+\d+$/.test(identifier)
    ? sql`SELECT user_id, NULL::text AS email FROM user_phones WHERE phone = ${identifier} AND verified_at IS NOT NULL`
    : sql`SELECT user_id, email FROM user_emails WHERE email = ${identifier}`;
  const rows = await sql`
    SELECT u.id, u.first_name, u.last_name, u.created_at, u.deletion_requested_at IS NOT NULL AS disabled,
           e.email, p.password_hash
    FROM users AS u
    JOIN (${contact}) AS e ON e.user_id = u.id
    JOIN user_passwords AS p ON p.user_id = u.id
    LIMIT 1
  `;
  const user = rows[0] as
    | {
        id: string;
        first_name: string;
        last_name: string;
        created_at: Date;
        email: string | null;
        password_hash: string;
        disabled: boolean;
      }
    | undefined;
  if (!user) return null;

  // STEP 2: Verify the supplied password against the stored hash.
  if (!(await verifyValue(password, user.password_hash))) return null;

  // STEP 3: Return user data without the password hash.
  return {
    id: user.id,
    disabled: user.disabled,
    first_name: user.first_name,
    last_name: user.last_name,
    email: user.email,
    created_at: user.created_at,
  };
}

/**
 * Adds a user with an email and password, then returns the stored user row.
 * 1. Generate identifiers and derive a salted scrypt password hash.
 * 2. Insert the user, email, and password in one transaction.
 */
export async function addUser(
  firstName: string,
  lastName: string,
  email: string,
  password: string,
) {
  // STEP 1: Prepare identifiers and the password hash expected by getUser.
  const userId = randomUUID();
  const emailId = randomUUID();
  const passwordHash = await hashValue(password);
  const sql = getDb();

  // STEP 2: Commit all three rows together or roll them all back on failure.
  const [users] = await sql.transaction([
    sql`
      INSERT INTO users (id, first_name, last_name, created_at)
      VALUES (${userId}, ${firstName}, ${lastName}, NOW())
      RETURNING id, first_name, last_name, created_at
    `,
    sql`
      INSERT INTO user_emails (id, user_id, email)
      VALUES (${emailId}, ${userId}, ${email})
    `,
    sql`
      INSERT INTO user_passwords (user_id, password_hash)
      VALUES (${userId}, ${passwordHash})
    `,
  ]);
  return users;
}
