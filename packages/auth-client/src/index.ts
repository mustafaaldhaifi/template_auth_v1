import { createAttemptStore } from './attempt';
import { createConfigReader } from './config';
import { createLogin } from './login';
import type { AuthClientOptions } from './options';
import { createProfile } from './profile';
import { createRegistration } from './registration';
import { createRequest } from './request';
import { createSessionManager } from './session';

export { codeLifetimeMinutes, verificationTimes, type Attempt } from './attempt';
export type { AuthClientOptions, AuthStorage } from './options';
export type { Signup, UsernameSignup } from './registration';
export { ApiError, restoreTime } from './request';
export { SessionEnded } from './session';

/**
 * Build an auth client without reading storage or contacting the backend.
 * 1. Normalize the origin once for requests and persisted records.
 * 2. Bind one request sender and session manager to this instance.
 * 3. Share those dependencies across the public account operations.
 */
export function createAuthClient(options: AuthClientOptions) {
  // STEP 1: Existing installations use the origin without trailing slashes.
  const config = { ...options, origin: options.origin?.trim().replace(/\/+$/, '') };

  // STEP 2: All protected operations share a single refresh lock.
  const request = createRequest(config);
  const sessions = createSessionManager(request, config);

  // STEP 3: Keep raw token writes and authenticated retries private.
  return {
    getAuthConfig: createConfigReader(config),
    ...createAttemptStore(config),
    ...createRegistration(request, sessions),
    ...createLogin(request, sessions),
    ...createProfile(sessions),
    protectedRequest: sessions.customRequest,
    readSession: sessions.readSession,
    clearSession: sessions.clearSession,
  };
}

export type AuthClient = ReturnType<typeof createAuthClient>;

/** Use an explicit client outside the UI so independent apps never share credentials. */
export function protectedRequest<T = unknown>(client: Pick<AuthClient, 'protectedRequest'>, path: string, fields: object = {}) {
  return client.protectedRequest<T>(path, fields);
}
