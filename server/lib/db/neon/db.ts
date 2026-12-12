import { randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { neon } from "@neondatabase/serverless";

/**
 * Creates a reusable Neon HTTP query function for server-side database calls.
 * 1. Require the connection string from the server environment.
 * 2. Initialize and return the parameterized SQL client.
 */
export function getDb() {
  // STEP 1: Require the configured database URL.
  const databaseUrl = process.env.DATABASE_URL;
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
 * Finds a user by email and verifies the supplied password.
 * 1. Read the user and stored password hash through their user ID.
 * 2. Derive and compare the password hash.
 * 3. Return public user data only when the password matches.
 */
export async function getUser(email: string, password: string) {
  // STEP 1: Find the user and password hash for this email.
  const sql = getDb();
  const rows = await sql`
    SELECT u.id, u.first_name, u.last_name, u.created_at,
           e.email, p.password_hash
    FROM users AS u
    JOIN user_emails AS e ON e.user_id = u.id
    JOIN user_passwords AS p ON p.user_id = u.id
    WHERE e.email = ${email}
    LIMIT 1
  `;
  const user = rows[0] as {
    id: string;
    first_name: string;
    last_name: string;
    created_at: Date;
    email: string;
    password_hash: string;
  } | undefined;
  if (!user) return null;

  // STEP 2: Verify the stored scrypt hash with a constant-time comparison.
  const match = /^scrypt\$16384\$8\$1\$([A-Za-z0-9_-]{22})\$([A-Za-z0-9_-]{86})$/.exec(
    user.password_hash,
  );
  if (!match) throw new Error("Unsupported password hash format.");
  const salt = Buffer.from(match[1], "base64url");
  const expectedHash = Buffer.from(match[2], "base64url");
  const actualHash = await new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, expectedHash.length, { N: 16384, r: 8, p: 1 }, (error, derivedKey) => {
      if (error) reject(error);
      else resolve(derivedKey);
    });
  });
  if (!timingSafeEqual(actualHash, expectedHash)) return null;

  // STEP 3: Return user data without the password hash.
  return {
    id: user.id,
    first_name: user.first_name,
    last_name: user.last_name,
    email: user.email,
    created_at: user.created_at,
  };
}

/**
 * Hashes a password in the format verified by getUser.
 * 1. Create a random salt and derive a scrypt digest.
 * 2. Encode both values with the algorithm parameters.
 */
export async function hashPassword(password: string) {
  // STEP 1: Derive the digest from a fresh salt.
  const salt = randomBytes(16);
  const digest = await new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 64, { N: 16384, r: 8, p: 1 }, (error, key) => error ? reject(error) : resolve(key));
  });
  // STEP 2: Preserve the existing password hash format.
  return `scrypt$16384$8$1$${salt.toString("base64url")}$${digest.toString("base64url")}`;
}

/**
 * Adds a user with an email and password, then returns the stored user row.
 * 1. Generate identifiers and derive a salted scrypt password hash.
 * 2. Insert the user, email, and password in one transaction.
 */
export async function addUser(firstName: string, lastName: string, email: string, password: string) {
  // STEP 1: Prepare identifiers and the password hash expected by getUser.
  const userId = randomUUID();
  const emailId = randomUUID();
  const passwordHash = await hashPassword(password);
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
