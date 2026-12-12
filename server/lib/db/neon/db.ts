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
