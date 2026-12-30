# @mustafaaldhaifi/auth-client

Framework-independent TypeScript client for the Musta authentication API.
Import createAuthClient and the AuthClientOptions type from @mustafaaldhaifi/auth-client.
Pass origin, platform (1 Android, 2 iOS, 3 web), storage and deviceDetail.
Use HTTPS and secure native storage. The web client uses same-origin requests
and HTTP-only session cookies. The host must proxy the existing API paths.

The returned client includes login, register, verifyCode, readSession,
getProfile, manageSessions and logout. No React or Expo installation is required.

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
