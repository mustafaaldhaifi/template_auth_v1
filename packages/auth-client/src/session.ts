import { AUTH_ERRORS, type AuthFields, type AuthResponse, type RefreshResponse, type SessionMetadata, type Tokens } from '@mustafaaldhaifi/auth-types';
import type { AuthClientOptions } from './options';

import { ApiError, type AuthRequestSender } from './request';

type Metadata = Omit<SessionMetadata, 'expires_in'>;
type SessionResponse = Partial<Tokens & Metadata> & { success?: boolean };
type LocalSession = Metadata & { tokens?: Tokens };

function hasMetadata(value: SessionResponse | null): value is SessionResponse & Metadata {
  return typeof value?.first_name === 'string' &&
    typeof value.access_expires_at === 'number' && Number.isSafeInteger(value.access_expires_at) &&
    typeof value.session_expires_at === 'number' && Number.isSafeInteger(value.session_expires_at) &&
    value.access_expires_at > 0 && value.access_expires_at <= value.session_expires_at;
}

const sessionEndingErrors = new Set<number>([
  AUTH_ERRORS.AUTH_TOKEN_REQUIRED, AUTH_ERRORS.AUTH_TOKEN_INVALID, AUTH_ERRORS.AUTH_TOKEN_EXPIRED,
  AUTH_ERRORS.AUTH_TOKEN_DEVICE_MISMATCH, AUTH_ERRORS.AUTH_REFRESH_TOKEN_INVALID, AUTH_ERRORS.AUTH_SESSION_INVALID,
  AUTH_ERRORS.DEVICE_NOT_REGISTERED, AUTH_ERRORS.DEVICE_INSTALLATION_REQUIRED, AUTH_ERRORS.DEVICE_INSTALLATION_INVALID,
]);

export class SessionEnded extends Error {}

function hasTokens(value: Partial<Tokens> | null): value is Tokens {
  return typeof value?.access_token === 'string' && !!value.access_token &&
    typeof value.refresh_token === 'string' && !!value.refresh_token;
}

/**
 * Keep credential rotation and invalidation local to one client.
 * 1. Scope the session key and revision to this configuration.
 * 2. Bind storage and renewal to the same request sender.
 * 3. Expose session operations without exposing the rotation lock.
 */
export function createSessionManager(request: AuthRequestSender, { origin, platform, storage }: AuthClientOptions) {
  // STEP 1: Independent clients must never wait for each other's refresh requests.
  const web = platform === 3;
  let rotation: Promise<void> | undefined;
  let revision = 0;
  let identity = 0;

  function sessionKey() {
    if (!origin) throw new Error('authUrlMissing');
    return 'session.' + new URL(origin).hostname;
  }

  // STEP 2: Use one revision for all reads, writes and retries.
  /**
   * Restore display state locally without treating it as server authorization.
   * 1. Distinguish storage failures from missing records.
   * 2. Validate the full lifetime independently of the short access lifetime.
   * 3. Remove unusable records without touching the installation ID.
   */
  async function readSession(): Promise<LocalSession> {
    // STEP 1: Keep storage errors retryable.
    const key = sessionKey();
    let raw;
    try {
      raw = await storage.getItem(key);
    } catch {
      throw new Error('sessionReadFailed');
    }
    if (raw === null) throw new SessionEnded();

    // STEP 2: Older native pairs gain their authoritative deadline on first rotation.
    let value;
    try {
      value = JSON.parse(raw);
    } catch {
      value = null;
    }
    if (!web && hasTokens(value) && !('session_expires_at' in value) &&
        'expires_at' in value && typeof value.expires_at === 'number') {
      value = { ...value, first_name: '', access_expires_at: value.expires_at,
        session_expires_at: value.expires_at + 30 * 86400000 };
    }
    if (hasMetadata(value) && value.session_expires_at > Date.now()) {
      const { first_name, access_expires_at, session_expires_at } = value;
      const metadata = { first_name, access_expires_at, session_expires_at };
      if (web) return metadata;
      if (hasTokens(value)) {
        const { access_token, refresh_token } = value;
        return { ...metadata, tokens: { access_token, refresh_token } };
      }
    }

    // STEP 3: An expired access token alone never reaches this branch.
    await clearSession();
    throw new SessionEnded();
  }

  /**
   * Persist a login or rotation and return the greeting name.
   * 1. Validate server deadlines and platform-specific credentials.
   * 2. Store only display metadata on web and the complete pair in secure native storage.
   */
  async function saveSession(data: RefreshResponse, rotated = false) {
    // STEP 1: Browser credentials stay in HttpOnly cookies.
    if (!hasMetadata(data) || (web ? data.success !== true : !hasTokens(data))) {
      throw new Error('invalidAuthResponse');
    }
    const { first_name, access_expires_at, session_expires_at } = data;
    const metadata = { first_name, access_expires_at, session_expires_at };

    // STEP 2: Replace the entire record in one write.
    const key = sessionKey();
    try {
      await storage.setItem(key, JSON.stringify(web ? metadata : {
        ...metadata, access_token: data.access_token, refresh_token: data.refresh_token,
      }));
    } catch {
      throw new Error('sessionSaveFailed');
    }
    revision++;
    if (!rotated) identity++;
    return first_name;
  }

  async function clearSession() {
    identity++;
    revision++;
    try {
      await storage.removeItem(sessionKey());
    } catch {
      throw new Error('sessionDeleteFailed');
    }
  }

  async function waitForRotation() {
    await rotation?.catch(() => undefined);
  }

  /**
   * Rotate once for all callers that received the same expired access token.
   * 1. Skip late expiry responses and share an in-flight request.
   * 2. Present both native credentials or rely on scoped browser cookies.
   * 3. Accept a still-valid token and release the lock on every outcome.
   */
  async function renew(version: number, tokens?: Tokens) {
    // STEP 1: Another request may have finished refreshing while this one was in flight.
    if (version !== revision) return;
    if (rotation) return rotation;

    // STEP 2: Use the raw request so refresh cannot recursively refresh itself.
    rotation = request('refresh-token', tokens ? { refresh_token: tokens.refresh_token } : {}, tokens?.access_token)
      .then(async data => {
        if (revision === version) await saveSession(data, true);
      })
      .catch(error => {
        // STEP 3: The device clock may be ahead or another tab may have refreshed.
        if (error instanceof ApiError && error.code === AUTH_ERRORS.AUTH_TOKEN_NOT_EXPIRED) return;
        throw error;
      })
      .finally(() => { rotation = undefined; });
    return rotation;
  }

  /**
   * Send a protected request with at most one replay.
   * 1. Refresh locally expired access only when protected data is needed.
   * 2. Handle server-reported expiry if the local clock lags behind.
   * 3. Clear rejected sessions while keeping transient failures retryable.
   */
  async function withSession<T>(send: (token?: string) => Promise<T>): Promise<T> {
    const owner = identity;
    let version = revision;
    try {
      // STEP 1: Share pending rotation and read the newly stored credentials.
      if (rotation) await rotation;
      version = revision;
      let session = await readSession();
      if (session.access_expires_at <= Date.now()) {
        await renew(version, session.tokens);
        version = revision;
        session = await readSession();
      }

      // STEP 2: Only the explicit access-expired response permits a replay.
      try {
        if (identity !== owner) throw new SessionEnded();
        return await send(session.tokens?.access_token);
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 401 || error.code !== AUTH_ERRORS.AUTH_TOKEN_EXPIRED) throw error;
        await renew(version, session.tokens);
        version = revision;
        const updated = await readSession();
        if (identity !== owner) throw new SessionEnded();
        return await send(updated.tokens?.access_token);
      }
    } catch (error) {
      // STEP 3: Never remove a newer session because an older request failed.
      if (error instanceof ApiError && sessionEndingErrors.has(error.code)) {
        if (version === revision) await clearSession();
        throw new SessionEnded();
      }
      throw error;
    }
  }

  function protectedRequest<A extends 'profile' | 'sessions', F extends AuthFields[A]>(
    action: A, fields: F,
  ): Promise<AuthResponse<A, F>> {
    return withSession(token => request(action, fields, token));
  }

  /**
   * Dispatch an application operation through the shared session.
   * 1. Restrict destinations to relative API paths and reserve transport fields.
   * 2. Reuse the account request rotation lock and single retry.
   */
  async function customRequest<T = unknown>(path: string, fields: object = {}): Promise<T> {
    // STEP 1: Do not let callers redirect credentials or override installation context.
    if (typeof path !== 'string' || !/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(path) ||
        /^(?:login|register|logout|refresh-token|forgot-password|reset-password|verify-code|resend-code|auth-config)$/i.test(path)) {
      throw new Error('invalidApiPath');
    }
    if (!fields || typeof fields !== 'object' || Array.isArray(fields) ||
        ['platform_id', 'installation_id', 'device_detail', 'toJSON'].some(key => key in fields)) {
      throw new Error('invalidApiFields');
    }

    // STEP 2: Keep credentials private to the transport.
    const payload = { ...fields };
    return withSession(token => request<T>(path, payload, token, true));
  }

  // STEP 3: Keep renewal internal to protected requests.
  return { readSession, saveSession, clearSession, waitForRotation, protectedRequest, customRequest };
}

export type SessionManager = ReturnType<typeof createSessionManager>;
