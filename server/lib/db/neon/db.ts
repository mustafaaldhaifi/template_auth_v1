import { randomUUID } from "node:crypto";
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
 * Adds a user to Neon and returns the stored row.
 * 1. Generate a UUID and get the database client.
 * 2. Insert the user's names with the current timestamp.
 */
export async function addUser(firstName: string, lastName: string) {
  // STEP 1: Prepare the user identifier and database client.
  const id = randomUUID();
  const sql = getDb();

  // STEP 2: Insert the user and return its stored values.
  return sql`
    INSERT INTO users (id, first_name, last_name, created_at)
    VALUES (${id}, ${firstName}, ${lastName}, NOW())
    RETURNING id, first_name, last_name, created_at
  `;
}
