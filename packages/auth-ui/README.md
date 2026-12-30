# @mustafaaldhaifi/auth-ui

Optional Expo SDK 58 UI for the Musta auth client. Install @mustafaaldhaifi/auth-ui in
an Expo Router project with compatible peers. For custom forms without Expo,
use @mustafaaldhaifi/auth-client directly.

## Integration

Use the peer dependencies listed in package.json. Configure the host's Google
native plugin, web API proxy and Expo Router session guards. This package
does not register routes or enforce permissions.

For installed packages, pass the public settings via the Expo app config.
Expo does not inline EXPO_PUBLIC values in node_modules. Merge this example
into your app.config.js and keep any existing extra values.

~~~js
extra: {
  ...config.extra,
  auth: {
    API_URL: process.env.EXPO_PUBLIC_API_URL,
    WEB_ORIGIN: process.env.EXPO_PUBLIC_WEB_ORIGIN,
    GOOGLE_WEB_CLIENT_ID: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
    GOOGLE_IOS_CLIENT_ID: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
    TURNSTILE_SITE_KEY: process.env.EXPO_PUBLIC_TURNSTILE_SITE_KEY,
  },
},
~~~

Only public values belong here. Mount
AuthUIProvider once above navigation. Omit features to use the server policy. AuthContext.Provider receives the current first name and the host's
signedIn(firstName) and signedOut() callbacks after session restoration.

~~~tsx
import { AuthContext, AuthUIProvider } from '@mustafaaldhaifi/auth-ui';

<AuthUIProvider
  theme={{ light: { accent: '#1957AC' }, dark: { accent: '#9DC7FF' } }}
  messages={{ ar: { signIn: 'دخول' }, en: { signIn: 'Log in' } }}
  logo={<Image source={logoSource} style={{ width: 34, height: 34 }} />}
>
  <AuthContext.Provider value={{ firstName, signedIn, signedOut }}>
    {children}
  </AuthContext.Provider>
</AuthUIProvider>
~~~

Web screens show the installed auth-ui version in the footer by default.
Use <AuthUIProvider showVersion={false}> to hide it. Native screens never
display the version, even when showVersion is true.

All visual overrides are optional. Missing keys use the original palette and
English or Arabic translations. The logo replaces the symbol inside the
sign-in, registration, verification and recovery badges. Keep {count} in
messages that format a number.

## Screen selection

Re-export only the screens wanted in the host's existing route files, e.g.

~~~tsx
export { LoginScreen as default } from '@mustafaaldhaifi/auth-ui';
~~~

The built-in Expo Router links expect /login, /register, /forgot-password,
/settings, /profile and /sessions. A custom screen can handle any of these.
Disable registration, forgotPassword or sessionManagement in the host flags
when omitting those destinations. Use SettingsScreen, ProfileScreen,
SessionsScreen, RegisterScreen and ForgotPasswordScreen for the other defaults.
VerificationForm is embedded in registration. It does not need its own route.
For custom forms, the package also exports AuthInput, ContactField, usePhoneDraft,
useRegister, useRecovery, useLanguage, useAppearance and useAuth.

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
