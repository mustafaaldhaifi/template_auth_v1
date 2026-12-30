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

## Username-only registration (1.3.0)

Set AUTH_FEATURES_JSON on the server and restart or redeploy:

    {"registration":true,"usernameLogin":true,"usernameRequired":true,"emailLogin":false,"phoneLogin":false,"googleLogin":false}

Apply migration 0003 first. Username is always required when it is the sole method.
The registration screen collects first name, last name, username and password with confirmation.
POST /api/register uses a register Turnstile token and no identifier or code.
The server limits direct registration to 10 requests per IP and 5 per device per minute.
The response uses the same session transport as login. Custom clients can call
client.registerUsername({ first, last, username, password }, turnstileToken)
to save the session and receive the first name. No second login is needed.
Enabling email, phone or Google disables this direct path. Contact signup still requires
verification. Without a verified recovery contact, a forgotten password cannot be reset.

## Protected project requests (1.4.0)

In Expo, import protectedRequest from @mustafaaldhaifi/auth-ui. In a standalone
client use client.protectedRequest or import protectedRequest from
@mustafaaldhaifi/auth-client and pass the client as the first argument.

~~~ts
import { protectedRequest } from '@mustafaaldhaifi/auth-ui';

const result = await protectedRequest<{ items: unknown[] }>('items/list', { page: 1 });
~~~

Use a relative path under /api without a leading slash. The transport sends POST
with JSON and adds platform_id and the native installation_id. On web, configure
your existing same-origin rewrite and development proxy for the chosen path,
forwarding installation_id and access_token cookies. Keep refresh cookies scoped
to /api/refresh-token. Return JSON or 204 (null). Response types are compile-time
only. Reserve auth error codes for the library. An explicit 401 access-expired
response permits one replay, so authenticate before performing side effects.

Inside an existing Next.js POST handler:

~~~ts
import { requireSession } from '@mustafaaldhaifi/auth-server';
import type { NextRequest } from 'next/server';

export async function POST(request: NextRequest) {
  const session = await requireSession(request);
  if (session instanceof Response) return session;
  const input = await request.json();
  // Validate application fields and enforce ownership using session.userId.
  return Response.json({ ok: true }, { headers: { 'Cache-Control': 'private, no-store' } });
}
~~~

Call requireSession before consuming the body. It returns signed userId and
sessionId after verification against the active installation and database.
The host controls resource permissions. The server helper also exports from
@mustafaaldhaifi/auth-server/require-session. No project endpoint is installed.
