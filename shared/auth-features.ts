export type AuthFeatures = Readonly<{
  usernameLogin: boolean;
  usernameRequired: boolean;
  usernameChange: boolean;
  usernameChangeDays: number;
  registration: boolean;
  emailLogin: boolean;
  phoneLogin: boolean;
  googleLogin: boolean;
  forgotPassword: boolean;
  accountDeletion: boolean;
  accountRestoration: boolean;
  sessionManagement: boolean;
}>;

const defaults: AuthFeatures = {
  usernameLogin: false, usernameRequired: false, usernameChange: true, usernameChangeDays: 30,
  registration: true, emailLogin: true, phoneLogin: true, googleLogin: true,
  forgotPassword: true, accountDeletion: true, accountRestoration: true, sessionManagement: true,
};

/**
 * Create an independent feature policy for one project.
 * 1. Reject malformed overrides, including unknown flags.
 * 2. Freeze the merged values and derive the available authentication flows.
 */
export function createAuthConfig(overrides: Partial<AuthFeatures> = {}) {
  // STEP 1: Environment JSON is not protected by TypeScript.
  if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides)) {
    throw new TypeError('Expected an auth feature object');
  }
  for (const [key, value] of Object.entries(overrides)) {
    const valid = key === 'usernameChangeDays'
      ? typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 36500
      : typeof value === 'boolean';
    if (!Object.hasOwn(defaults, key) || !valid) {
      throw new TypeError('Invalid auth feature: ' + key);
    }
  }

  // STEP 2: Each closure uses its own snapshot, never a process-wide mutable setting.
  const AUTH_FEATURES = Object.freeze({ ...defaults, ...overrides });
  if (AUTH_FEATURES.usernameRequired && !AUTH_FEATURES.usernameLogin) {
    throw new TypeError('usernameRequired requires usernameLogin');
  }
  const contactPasswordEnabled = AUTH_FEATURES.emailLogin || AUTH_FEATURES.phoneLogin;
  const usernameOnly = AUTH_FEATURES.usernameLogin && !contactPasswordEnabled && !AUTH_FEATURES.googleLogin;
  const passwordEnabled = contactPasswordEnabled || AUTH_FEATURES.usernameLogin;
  return {
    AUTH_FEATURES, passwordEnabled, contactPasswordEnabled, usernameOnly,
    registrationEnabled: AUTH_FEATURES.registration && (passwordEnabled || AUTH_FEATURES.googleLogin),
    recoveryEnabled: AUTH_FEATURES.forgotPassword && contactPasswordEnabled,
    contactEnabled: (type: 'email' | 'phone') => type === 'phone' ? AUTH_FEATURES.phoneLogin : AUTH_FEATURES.emailLogin,
  };
}

export const { AUTH_FEATURES, passwordEnabled, registrationEnabled, recoveryEnabled, contactEnabled } = createAuthConfig();

const reserved = new Set(['admin', 'administrator', 'support', 'root', 'system', 'security', 'help', 'api']);

/** Validate ASCII before case folding so Unicode lookalikes cannot become valid handles. */
export function normalizeUsername(input: string): string | null {
  if (!/^[A-Za-z0-9._]{3,30}$/.test(input) || !/[A-Za-z]/.test(input)) return null;
  const username = input.toLowerCase();
  return reserved.has(username) ? null : username;
}
