import { randomUUID } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { hashValue } from "../../auth/crypto/cryptoms";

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
 * Resolve one password account before reserving a shared failure counter.
 * 1. Match the normalized identifier in its own namespace.
 * 2. Require a password and preserve disabled accounts for restoration.
 */
export async function readPasswordAccount(identifier: { type: "email" | "phone" | "username"; value: string }) {
  // STEP 1: Username lookup never authenticates an unverified contact.
  const sql = getDb();
  const { type, value } = identifier;
  const contact = type === "username"
    ? sql`SELECT id AS user_id FROM users WHERE username = ${value}`
    : type === "phone"
      ? sql`SELECT user_id FROM user_phones WHERE phone = ${value} AND verified_at IS NOT NULL`
      : sql`SELECT user_id FROM user_emails WHERE email = ${value}`;

  // STEP 2: The strategy must verify this hash before returning the identity.
  const [row] = await sql`
    SELECT u.id, u.deletion_requested_at IS NOT NULL AS disabled, p.password_hash
    FROM users AS u
    JOIN (${contact}) AS e ON e.user_id = u.id
    JOIN user_passwords AS p ON p.user_id = u.id
    LIMIT 1
  `;
  return row as { id: string; disabled: boolean; password_hash: string } | undefined;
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
  // STEP 1: Prepare identifiers and the password hash used by password login.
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
