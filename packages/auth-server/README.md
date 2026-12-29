# @mustafaaldhaifi/auth-server

Next.js App Router integration for Node.js. Install @mustafaaldhaifi/auth-server in
a Next.js 16.5.1 host. The package exports individual handlers so each route imports only its own
implementation. Import these modules from server code only.

~~~ts
export { POST } from "@mustafaaldhaifi/auth-server/login";
~~~

The same pattern applies to register, verify-code, resend-code, forgot-password,
reset-password, profile, sessions, refresh-token and logout. The package does
not register any URLs. Keep the host proxy matcher and re-export the proxy
from @mustafaaldhaifi/auth-server/proxy.

The host and package must resolve the same Next.js installation.
The npm package is compiled JavaScript. Set AUTH_FEATURES_JSON on the server
to override defaults, e.g. {"phoneLogin":false}. Use the same configuration
in the UI. Invalid flags prevent initialization. The host provides WEB_ORIGIN,
NEON_DATABASE_URL, REDIS_URL, SERVER_KEY, TURNSTILE_SECRET_KEY, SMTP_HOST,
SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM, PHONE_CODE_INBOX and
GOOGLE_WEB_CLIENT_ID as appropriate. Keep these settings outside the package.
Preserve the host proxy matcher for API requests and installation cookies.

The migrate subpath exports migrate(client) for an existing connection
and runMigrations() for the host CLI. SQL files live under database/.
Import runMigrations from @mustafaaldhaifi/auth-server/migrate
in an ESM script and await it from the configured host directory. Run schema
changes separately from builds. The workspace template uses npm run db:migrate.
