# @mustafaaldhaifi/auth-config

Create independent feature settings for each application. Username sign-in is opt-in. Existing sign-in methods remain enabled by default.

~~~ts
import { createAuthConfig } from '@mustafaaldhaifi/auth-config';

const policy = createAuthConfig({ googleLogin: false, phoneLogin: false });
const features = policy.AUTH_FEATURES;
~~~

Pass features to AuthUIProvider and use registrationEnabled and recoveryEnabled
from the same policy for host navigation. Available booleans are registration,
emailLogin, phoneLogin, googleLogin, forgotPassword, accountDeletion,
accountRestoration and sessionManagement. Unknown keys and invalid values throw.

Set AUTH_FEATURES_JSON in the Next.js environment to your overrides, e.g.
`{"googleLogin":false,"phoneLogin":false}`. Restart or redeploy the server.
UI preferences never authorize server operations. Do not put secrets in feature flags.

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
