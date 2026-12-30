import { createAuthConfig } from '@mustafaaldhaifi/auth-config';
import { type AuthUIProps, LoginScreen } from '@mustafaaldhaifi/auth-ui';
import { createAuthClient } from '@mustafaaldhaifi/auth-client';
import { AUTH_ERRORS, type AuthErrorCode } from '@mustafaaldhaifi/auth-types';
import { runMigrations } from '@mustafaaldhaifi/auth-server/migrate';
import { POST } from '@mustafaaldhaifi/auth-server/login';
import { createLogin } from '@mustafaaldhaifi/auth-core';

import { protectedRequest as requestFromUI } from '@mustafaaldhaifi/auth-ui';
import { protectedRequest, type AuthClient } from '@mustafaaldhaifi/auth-client';
import { requireSession } from '@mustafaaldhaifi/auth-server';
import type { NextRequest } from 'next/server';

declare const client: AuthClient;
declare const req: NextRequest;
const bound: Promise<{ ok: boolean }> = client.protectedRequest('items/list', {});
const standalone: Promise<number[]> = protectedRequest(client, 'items/list', {});
const uiRequest: Promise<string[]> = requestFromUI('items/list');
const checked: Promise<Response | { userId: string; sessionId: string }> = requireSession(req);
void [bound, standalone, uiRequest, checked];

const config = createAuthConfig({ googleLogin: false });
const ui: AuthUIProps = { features: config.AUTH_FEATURES, children: null };
const code: AuthErrorCode = AUTH_ERRORS.FEATURE_DISABLED;
void [LoginScreen, createAuthClient, createLogin, POST, ui, code];
// @ts-expect-error Non-boolean flags must be rejected by the distributed types.
createAuthConfig({ phoneLogin: 'false' });
const migrate: () => Promise<void> = runMigrations;
void migrate;
