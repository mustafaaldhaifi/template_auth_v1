# @musta/auth-ui

Optional Expo SDK 58 UI for the Musta auth client. This is a private TypeScript
workspace package. Run npm install from the repository root to link the packages.
Apps with custom screens can depend directly on @musta/auth-client and
@musta/auth-types without importing this package or its Expo dependencies.

## Integration

Use the peer dependencies in package.json and configure the public environment
variables shown in ../../client/.env.example. Keep the host app's Google native
configuration, web API proxy and Expo Router session guards. The UI does not
register routes or enforce server permissions.

The working integration is in ../../client/src/app/_layout.tsx. Mount
AuthUIProvider once above navigation. Supply the same feature flags as the
server. AuthContext.Provider receives the current first name and the host's
signedIn(firstName) and signedOut() callbacks after session restoration.

~~~tsx
import { AuthContext, AuthUIProvider } from '@musta/auth-ui';

<AuthUIProvider
  features={AUTH_FEATURES}
  theme={{ light: { accent: '#1957AC' }, dark: { accent: '#9DC7FF' } }}
  messages={{ ar: { signIn: 'دخول' }, en: { signIn: 'Log in' } }}
  logo={<Image source={logoSource} style={{ width: 34, height: 34 }} />}
>
  <AuthContext.Provider value={{ firstName, signedIn, signedOut }}>
    {children}
  </AuthContext.Provider>
</AuthUIProvider>
~~~

All visual overrides are optional. Missing keys use the original palette and
English or Arabic translations. The logo replaces the symbol inside the
sign-in, registration, verification and recovery badges. Keep {count} in
messages that format a number.

## Screen selection

Re-export only the screens wanted in the host's existing route files, e.g.

~~~tsx
export { LoginScreen as default } from '@musta/auth-ui';
~~~

The built-in Expo Router links expect /login, /register, /forgot-password,
/settings, /profile and /sessions. A custom screen can handle any of these.
Disable registration, forgotPassword or sessionManagement in the host flags
when omitting those destinations. Use SettingsScreen, ProfileScreen,
SessionsScreen, RegisterScreen and ForgotPasswordScreen for the other defaults.
VerificationForm is embedded in registration. It does not need its own route.
For custom forms, the package also exports AuthInput, ContactField, usePhoneDraft,
useRegister, useRecovery, useLanguage, useAppearance and useAuth.
