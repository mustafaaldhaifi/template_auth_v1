# Next.js authentication host

This directory is the Vercel project root. Deploy it from the full repository.
It imports private npm workspaces, so copying server/ alone will not work.
No registry publication is needed.

## Local setup

1. Install Node.js 24 and run `npm ci` from the repository root.
2. Copy server/.env.example to server/.env.local and supply project-specific values.
   Keep credentials out of version control. WEB_ORIGIN is the browser app origin.
   Use the existing SERVER_KEY for an existing database.
3. For a new database, follow [the migration guide](database/README.md).
   Never point initial setup at an unmanaged production database.
4. From the repository root run `npm run dev:server` for development, or
   `npm run build:server` followed by `npm run start --workspace=server`
   to check production locally.

## Deploy to Vercel

1. Import the repository as a Next.js project with Root Directory set to
   `server`. Allow source files outside the root directory in the build.
   Keep the root package-lock.json, shared/ and packages/ in the repository.
2. Use Node.js 24.x and the Next.js preset. Keep the default install and
   output settings. The server workspace build script runs `next build`.
3. Set the variables listed in [.env.example](.env.example) for each target
   environment. Use separate preview credentials and databases. Configure
   the matching Google client, Turnstile keys, Redis and email transport.
4. Apply any pending migrations separately to the intended database before
   deploying. Builds do not run database migrations.
5. Deploy and configure the client's EXPO_PUBLIC_API_URL and existing web
   rewrites for the deployed server. Rebuild both apps after changing
   [feature flags](../shared/auth-features.ts).

See [Vercel monorepos](https://vercel.com/docs/monorepos) for project settings.

## Ownership

The host owns route paths, the static proxy matcher and deployment settings.
[The server package](../packages/auth-server/README.md) owns the handlers,
request schemas, proxy logic, adapters and SQL files.
