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
