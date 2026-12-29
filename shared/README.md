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

Set AUTH_FEATURES_JSON in the Next.js environment to the same overrides, e.g.
`{"googleLogin":false,"phoneLogin":false}`. Restart or redeploy the server.
UI preferences never authorize server operations. Do not put secrets in feature flags.

## Username sign-in (1.1.0)

Apply database/0003_add_username.sql from auth-server before enabling this feature.
Merge the following settings into AUTH_FEATURES_JSON on the server and
EXPO_PUBLIC_AUTH_FEATURES_JSON in the Expo template (or pass them to createAuthConfig in another app).

    {"usernameLogin":true,"usernameRequired":false,"usernameChange":true,"usernameChangeDays":30}

Set usernameRequired to true to require a username for new accounts, including Google.
Existing accounts can still sign in and claim their first username in Profile.
Disable usernameChange to prevent subsequent changes. The cooldown starts at assignment
and accepts 0–36500 whole days (0 disables the wait).
Names are case-insensitive, 3–30 ASCII letters, digits, dots or underscores, with at least
one letter. Reserved names are admin, administrator, support, root, system, security, help and api.
Password sign-in accepts a username. Recovery still requires an enabled email or phone contact.
