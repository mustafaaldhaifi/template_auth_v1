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

## Username sign-in (1.1.0)

Apply database/0003_add_username.sql from auth-server before enabling this feature.
Merge the following settings into AUTH_FEATURES_JSON on the server.

    {"usernameLogin":true,"usernameRequired":false,"usernameChange":true,"usernameChangeDays":30}

Set usernameRequired to true to require a username for new accounts, including Google.
Existing accounts can still sign in and claim their first username in Profile.
Disable usernameChange to prevent subsequent changes. The cooldown starts at assignment
and accepts 0–36500 whole days (0 disables the wait).
Names are case-insensitive, 3–30 ASCII letters, digits, dots or underscores, with at least
one letter. Reserved names are admin, administrator, support, root, system, security, help and api.
Password sign-in accepts a username. Recovery still requires an enabled email or phone contact.

## Server-controlled features (1.2.0)

Configure AUTH_FEATURES_JSON on the server and restart or redeploy it.
In Next.js add app/api/auth-config/route.ts (included in the template):

~~~ts
import { connection } from 'next/server';
import { GET as readConfig } from '@mustafaaldhaifi/auth-server/auth-config';

export async function GET() {
  await connection();
  return readConfig();
}
~~~

Forward GET /api/auth-config through your web proxy in development and production.
It returns only public feature settings. Keep authorization checks on the server.

Use <AuthUIProvider> without features and read useAuthFeatures() inside it for
navigation guards. The provider refreshes at startup and on foreground.
client.getAuthConfig() returns validated flags, falling back to the last good
snapshot for that origin. With no snapshot, 404 returns null for older servers
(the provider uses legacyFeatures or defaults). Other failures reject and the
provider disables controls and retries after 30 seconds. Explicit features
preserves local mode and skips fetching. Cached controls can be stale offline.
