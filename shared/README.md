# @mustafaaldhaifi/auth-config

Create independent feature settings for each application. All flags default to true.

~~~ts
import { createAuthConfig } from '@mustafaaldhaifi/auth-config';

const policy = createAuthConfig({ googleLogin: false, phoneLogin: false });
const features = policy.AUTH_FEATURES;
~~~

Pass features to AuthUIProvider and use registrationEnabled and recoveryEnabled
from the same policy for host navigation. Available booleans are registration,
emailLogin, phoneLogin, googleLogin, forgotPassword, accountDeletion,
accountRestoration and sessionManagement. Unknown keys and non-booleans throw.

Set AUTH_FEATURES_JSON in the Next.js environment to the same overrides, e.g.
`{"googleLogin":false,"phoneLogin":false}`. Restart or redeploy the server.
UI preferences never authorize server operations. Do not put secrets in feature flags.
