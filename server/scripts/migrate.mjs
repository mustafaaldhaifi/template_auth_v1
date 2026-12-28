import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { Client } from "@neondatabase/serverless";
import nextEnv from "@next/env";

const directory = new URL("../database/migrations/", import.meta.url);

/**
 * Apply ordered SQL files atomically to a new or previously migrated database.
 * 1. Load versioned files and normalize line endings for cross-platform checksums.
 * 2. Serialize migrations and read the database history.
 * 3. Reject incompatible history or an unmanaged auth schema.
 * 4. Apply pending files and commit their checksums, rolling back on failure.
 */
export async function migrate(client) {
  // STEP 1: Treat every SQL file as part of the ordered migration history.
  const files = (await readdir(directory)).filter(name => name.endsWith(".sql")).sort();
  const migrations = [];
  for (const name of files) {
    if (!/^\d{4}_[a-z0-9_]+\.sql$/.test(name) ||
        migrations.at(-1)?.name.slice(0, 4) === name.slice(0, 4)) {
      throw new Error(`Invalid or duplicate migration version: ${name}`);
    }
    const sql = (await readFile(new URL(name, directory), "utf8")).replace(/\r\n/g, "\n");
    migrations.push({ name, sql, checksum: createHash("sha256").update(sql).digest("hex") });
  }
  if (!migrations.length) throw new Error("No migration files found.");

  // STEP 2: Hold the lock until commit or rollback, including first-time setup.
  await client.query("BEGIN");
  try {
    await client.query("SET LOCAL search_path = pg_catalog, public");
    await client.query("SELECT pg_advisory_xact_lock(hashtext('auth_schema_migrations'))");
    await client.query(`CREATE TABLE IF NOT EXISTS public.auth_schema_migrations (
      name text PRIMARY KEY,
      checksum text NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`);
    const { rows } = await client.query("SELECT name, checksum FROM public.auth_schema_migrations ORDER BY name");

    // STEP 3: Never assume existing tables match a migration that was not recorded.
    if (!rows.length) {
      const existing = await client.query("SELECT to_regclass('public.users') AS users");
      if (existing.rows[0].users) throw new Error("Existing users table without migration history. Use a new database.");
    }
    for (const [index, row] of rows.entries()) {
      const file = migrations[index];
      if (file?.name !== row.name || file.checksum !== row.checksum) {
        throw new Error(`Migration history mismatch at ${row.name}. Restore the original files.`);
      }
    }

    // STEP 4: Keep schema changes and their history in the same transaction.
    const pending = migrations.slice(rows.length);
    for (const { name, sql, checksum } of pending) {
      await client.query(sql);
      await client.query("INSERT INTO public.auth_schema_migrations (name, checksum) VALUES ($1, $2)", [name, checksum]);
    }
    await client.query("COMMIT");
    return pending.map(file => file.name);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

/**
 * Run the migration command with the server's environment.
 * 1. Resolve the direct Neon endpoint for the configured database.
 * 2. Apply migrations on one connection and always close it.
 */
async function main() {
  // STEP 1: Keep the app's pooled connection string unchanged.
  nextEnv.loadEnvConfig(process.cwd());
  if (!process.env.NEON_DATABASE_URL) throw new Error("NEON_DATABASE_URL is required.");
  const url = new URL(process.env.NEON_DATABASE_URL);
  if (url.hostname.endsWith(".neon.tech")) url.hostname = url.hostname.replace(/-pooler\./, ".");

  // STEP 2: A dedicated session keeps the transaction and lock together.
  const client = new Client({ connectionString: url.href });
  try {
    await client.connect();
    const applied = await migrate(client);
    console.log(applied.length ? `Applied: ${applied.join(", ")}` : "Database is up to date.");
  } finally {
    await client.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    console.error("Migration failed:", error.message.replace(/postgres(?:ql)?:\/\/\S+/gi, "[redacted]"));
    process.exitCode = 1;
  });
}
