// Public build-time settings. Rebuild both apps after changing these flags.
export const AUTH_FEATURES = {
  registration: true,
  emailLogin: true,
  phoneLogin: true,
  googleLogin: true,
  forgotPassword: true,
  accountDeletion: true,
  accountRestoration: true,
  sessionManagement: true,
} as const;

export const passwordEnabled = AUTH_FEATURES.emailLogin || AUTH_FEATURES.phoneLogin;
export const registrationEnabled = AUTH_FEATURES.registration && (passwordEnabled || AUTH_FEATURES.googleLogin);
export const recoveryEnabled = AUTH_FEATURES.forgotPassword && passwordEnabled;

export function contactEnabled(type: 'email' | 'phone') {
  return type === 'phone' ? AUTH_FEATURES.phoneLogin : AUTH_FEATURES.emailLogin;
}
