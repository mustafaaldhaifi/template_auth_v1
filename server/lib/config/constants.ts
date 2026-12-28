/** Server policy defaults. Credentials and deployment overrides stay in the environment. */
export const SERVER_CONFIG = {
  jwt: {
    accessSeconds: 30,
    keyLookupTimeoutMs: 3_000,
  },
  session: {
    lifetimeSeconds: 30 * 24 * 60 * 60,
  },
  cookies: {
    installationMaxAgeSeconds: 365 * 24 * 60 * 60,
  },
  web: {
    defaultOrigin: "https://template-auth-web.vercel.app",
  },
  turnstile: {
    verificationUrl: "https://challenges.cloudflare.com/turnstile/v0/siteverify",
    timeoutMs: 8_000,
    tokenMaxLength: 2048,
  },
  redis: {
    rateLimitTimeoutMs: 3_000,
    signingKeyScanCount: 100,
    pendingLeaseMs: 60_000,
    pendingRetryMs: 1_000,
  },
  logging: {
    minEnvValueLengthToRedact: 8,
    maxFieldLength: 8_000,
    maxCauseDepth: 2,
  },
  verification: {
    codeLength: 6,
    expirationMinutes: 5,
    signupLifetimeHours: 24,
    recoveryCooldownSeconds: 30,
    phoneCooldownSeconds: 30,
    phoneAttemptWindowSeconds: 300,
    phoneMaxAttempts: 5,
  },
  delivery: {
    // Temporary destination until the SMS provider is configured.
    phoneInbox: "mustafaaldhaifi@gmail.com",
    implicitTlsPort: 465,
  },
  account: {
    restorationHours: 720,
  },
  validation: {
    newPasswordMinLength: 8,
    passwordMaxLength: 128,
    emailMaxLength: 254,
    nameMaxLength: 80,
    deviceNameMaxLength: 100,
    osVersionMaxLength: 50,
    googleTokenMaxLength: 8192,
    googleSubjectMaxLength: 255,
  },
  rateLimits: {
    // Redis rate-limit rules express both duration and block in seconds.
    login: {
      ip: { points: 30, duration: 60 },
      device: { points: 10, duration: 60 },
      identifier: {
        duration: 24 * 60 * 60,
        levels: [
          { attempts: 5, block: 5 * 60 },
          { attempts: 9, block: 4 * 60 },
          { attempts: 11, block: 60 * 60 },
          { attempts: 12, block: 2 * 60 * 60 },
          { attempts: 20, block: 24 * 60 * 60 },
        ],
      },
    },
  },
} as const;
