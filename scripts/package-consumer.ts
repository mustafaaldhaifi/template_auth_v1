import { createAuthConfig } from '@mustafaaldhaifi/auth-config';
import { type AuthUIProps, LoginScreen } from '@mustafaaldhaifi/auth-ui';
import { createAuthClient } from '@mustafaaldhaifi/auth-client';
import { AUTH_ERRORS, type AuthErrorCode } from '@mustafaaldhaifi/auth-types';
import { runMigrations } from '@mustafaaldhaifi/auth-server/migrate';
import { POST } from '@mustafaaldhaifi/auth-server/login';
import { createLogin } from '@mustafaaldhaifi/auth-core';

const config = createAuthConfig({ googleLogin: false });
const ui: AuthUIProps = { features: config.AUTH_FEATURES, children: null };
const code: AuthErrorCode = AUTH_ERRORS.FEATURE_DISABLED;
void [LoginScreen, createAuthClient, createLogin, POST, ui, code];
// @ts-expect-error Non-boolean flags must be rejected by the distributed types.
createAuthConfig({ phoneLogin: 'false' });
const migrate: () => Promise<void> = runMigrations;
void migrate;
