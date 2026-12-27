import * as SecureStore from 'expo-secure-store';

import { ApiError, origin, request, web } from './request';

type Tokens = { access_token: string; refresh_token: string };
type Metadata = { first_name: string; access_expires_at: number; session_expires_at: number };
type SessionResponse = Partial<Tokens & Metadata> & { success?: boolean };
type LocalSession = Metadata & { tokens?: Tokens };

function hasMetadata(value: SessionResponse | null): value is SessionResponse & Metadata {
  return typeof value?.first_name === 'string' &&
    typeof value.access_expires_at === 'number' && Number.isSafeInteger(value.access_expires_at) &&
    typeof value.session_expires_at === 'number' && Number.isSafeInteger(value.session_expires_at) &&
    value.access_expires_at > 0 && value.access_expires_at <= value.session_expires_at;
}

export class SessionEnded extends Error {}

let rotation: Promise<void> | undefined;
let revision = 0;

function sessionKey() {
  if (!origin) throw new Error('authUrlMissing');
  return 'session.' + new URL(origin).hostname;
}

function hasTokens(value: Partial<Tokens> | null): value is Tokens {
  return typeof value?.access_token === 'string' && !!value.access_token &&
    typeof value.refresh_token === 'string' && !!value.refresh_token;
}

/**
 * Restore display state locally without treating it as server authorization.
 * 1. Distinguish storage failures from missing records.
 * 2. Validate the full lifetime independently of the short access lifetime.
 * 3. Remove unusable records without touching the installation ID.
 */
export async function readSession(): Promise<LocalSession> {
  // STEP 1: Keep storage errors retryable.
  const key = sessionKey();
  let raw;
  try {
    raw = web ? localStorage.getItem(key) : await SecureStore.getItemAsync(key);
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
 * 2. Store only display metadata on web and the complete pair in SecureStore.
 */
export async function saveSession(data: SessionResponse) {
  // STEP 1: Browser credentials stay in HttpOnly cookies.
  if (!hasMetadata(data) || (web ? data.success !== true : !hasTokens(data))) {
    throw new Error('invalidAuthResponse');
  }
  const { first_name, access_expires_at, session_expires_at } = data;
  const metadata = { first_name, access_expires_at, session_expires_at };

  // STEP 2: Replace the entire record in one write.
  const key = sessionKey();
  try {
    if (web) localStorage.setItem(key, JSON.stringify(metadata));
    else await SecureStore.setItemAsync(key, JSON.stringify({
      ...metadata, access_token: data.access_token, refresh_token: data.refresh_token,
    }));
  } catch {
    throw new Error('sessionSaveFailed');
  }
  revision++;
  return first_name;
}

export async function clearSession() {
  revision++;
  try {
    if (web) localStorage.removeItem(sessionKey());
    else await SecureStore.deleteItemAsync(sessionKey());
  } catch {
    throw new Error('sessionDeleteFailed');
  }
}

export async function waitForRotation() {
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
      if (revision === version) await saveSession(data);
    })
    .catch(error => {
      // STEP 3: The device clock may be ahead or another tab may have refreshed.
      if (error instanceof ApiError && error.code === 1010) return;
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
export async function protectedRequest(action: 'profile' | 'sessions', fields: Record<string, unknown> = {}) {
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
      return await request(action, fields, session.tokens?.access_token);
    } catch (error) {
      if (!(error instanceof ApiError) || error.code !== 1003) throw error;
      await renew(version, session.tokens);
      version = revision;
      const updated = await readSession();
      return await request(action, fields, updated.tokens?.access_token);
    }
  } catch (error) {
    // STEP 3: Never remove a newer session because an older request failed.
    if (error instanceof ApiError && [1001, 1002, 1003, 1004, 1006, 1007, 3001, 3002, 3003].includes(error.code)) {
      if (version === revision) await clearSession();
      throw new SessionEnded();
    }
    throw error;
  }
}
