import { createAuthConfig } from '../../../shared/auth-features';

const overrides = process.env.EXPO_PUBLIC_AUTH_FEATURES_JSON;
export const { AUTH_FEATURES, passwordEnabled, registrationEnabled, recoveryEnabled, contactEnabled } =
  createAuthConfig(overrides ? JSON.parse(overrides) : {});
