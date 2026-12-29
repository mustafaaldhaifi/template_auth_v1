# Auth database migrations

## Set up a new project

1. Create an empty Neon database and choose a role that can create tables in `public`.
2. From the repository root, install all workspaces with `npm ci` using Node.js 24.
3. Set `NEON_DATABASE_URL` in `server/.env.local` to the **new project's database**. Check that your shell does not override it. The command converts a standard Neon pooled hostname to its direct endpoint.
4. Run `npm run db:migrate` from the repository root. Run it again to check that it reports `Database is up to date.`

The command creates ten application tables, their constraints and indexes, and
`public.auth_schema_migrations`. The only initial rows outside the migration
history are platform codes. No users, sessions, API policies or secrets are copied.

## Compatibility

- The original database has no migration history. Keep it separate. The runner
  stops if it finds an existing `public.users` table without recorded migrations.
- New projects follow the Expo client mapping of 1 for Android, 2 for iOS and
  3 for web. The source database labels 1 as iOS and 2 as Android. Do not
  import device records without checking how their platform IDs were assigned.
- Keep `devices.intallation_id` spelled as shown because the server queries use it.

## Add a migration

Append a file such as `0003_add_index.sql` under `packages/auth-server/database/` at the repository root. Use a unique
four-digit increasing version, lowercase letters, digits and underscores.
Qualify tables with `public.`. Keep transaction control out of SQL files.
The runner locks the migration history, verifies the checksums of applied
files and runs all pending SQL in one transaction. A failure rolls back the
batch. Restore any changed historical files and put corrections in a new file.
