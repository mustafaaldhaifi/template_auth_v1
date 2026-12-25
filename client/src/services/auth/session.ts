import * as SecureStore from 'expo-secure-store';

import { ApiError, origin, request, web } from './request';

type Tokens = { access_token: string; refresh_token: string };
type SessionResponse = Partial<Tokens> & { success?: boolean; expires_in?: number };

export class SessionEnded extends Error {}

let rotation: Promise<void> | undefined;
let revision = 0;

function sessionKey() {
  if (!origin) throw new Error('رابط خادم المصادقة غير مضبوط.');
  return 'session.' + new URL(origin).hostname;
}

function hasTokens(value: Partial<Tokens> | null): value is Tokens {
  return typeof value?.access_token === 'string' && !!value.access_token &&
    typeof value.refresh_token === 'string' && !!value.refresh_token;
}

/**
 * Restore the credential pair used by protected requests and logout.
 * 1. Leave browser credentials to HttpOnly cookies.
 * 2. Distinguish unavailable storage from missing or malformed credentials.
 */
export async function readSession(): Promise<Tokens | undefined> {
  // STEP 1: Never expose browser tokens to JavaScript.
  if (web) return undefined;

  // STEP 2: A temporary SecureStore failure should permit retry.
  const raw = await SecureStore.getItemAsync(sessionKey()).catch(() => {
    throw new Error('تعذّر قراءة الجلسة من الجهاز.');
  });
  if (!raw) throw new SessionEnded();
  try {
    const tokens = JSON.parse(raw);
    if (hasTokens(tokens)) return tokens;
  } catch {
    // Malformed local credentials require a fresh login.
  }
  throw new SessionEnded();
}

/**
 * Accept a login or rotation response.
 * 1. Confirm cookie issuance on web or validate the native credentials.
 * 2. Replace the native pair together before releasing waiting requests.
 */
export async function saveSession(data: SessionResponse) {
  // STEP 1: The browser applies both Set-Cookie headers before fetch resolves.
  const invalid = 'استجابة غير متوقعة من خادم المصادقة.';
  if (web) {
    if (data?.success !== true) throw new Error(invalid);
  } else {
    const lifetime = data?.expires_in;
    if (!hasTokens(data) || typeof lifetime !== 'number' || !Number.isFinite(lifetime) || lifetime <= 0) {
      throw new Error(invalid);
    }
    // STEP 2: Keep the existing storage key and format for installed clients.
    const session = {
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: Date.now() + lifetime * 1000,
    };
    await SecureStore.setItemAsync(sessionKey(), JSON.stringify(session)).catch(() => {
      throw new Error('تعذّر حفظ الجلسة على الجهاز. أعد المحاولة.');
    });
  }
  revision++;
}

export async function clearSession() {
  revision++;
  if (!web) await SecureStore.deleteItemAsync(sessionKey()).catch(() => {
    throw new Error('تعذّر حذف الجلسة من الجهاز. أعد المحاولة.');
  });
}

export async function waitForRotation() {
  await rotation?.catch(() => undefined);
}

/**
 * Rotate once for all callers that received the same expired access token.
 * 1. Skip late expiry responses and share an in-flight request.
 * 2. Present both native credentials or rely on scoped browser cookies.
 * 3. Accept an already renewed web session and release the lock on every outcome.
 */
async function renew(version: number, tokens?: Tokens) {
  // STEP 1: Another request may have finished refreshing while this one was in flight.
  if (version !== revision) return;
  if (rotation) return rotation;

  // STEP 2: Use the raw request so refresh cannot recursively refresh itself.
  rotation = request('refresh-token', tokens ? { refresh_token: tokens.refresh_token } : {}, tokens?.access_token)
    .then(saveSession)
    .catch(error => {
      // STEP 3: Another browser tab may already have updated the shared cookies.
      if (web && error instanceof ApiError && error.code === 1010) return;
      throw error;
    })
    .finally(() => { rotation = undefined; });
  return rotation;
}

/**
 * Send a protected request with at most one replay.
 * 1. Wait for pending rotation and use the latest access credential.
 * 2. Refresh only on the server's explicit token-expired code.
 * 3. End rejected sessions while leaving network and server failures retryable.
 */
export async function protectedRequest(action: 'profile' | 'sessions', fields: Record<string, unknown> = {}) {
  let version = revision;
  try {
    // STEP 1: Avoid sending a known stale token while rotation is pending.
    if (rotation) await rotation;
    version = revision;
    const tokens = await readSession();
    try {
      return await request(action, fields, tokens?.access_token);
    } catch (error) {
      // STEP 2: Replay outside the first request's catch boundary.
      if (!(error instanceof ApiError) || error.code !== 1003) throw error;
      await renew(version, tokens);
      version = revision;
      const updated = await readSession();
      return await request(action, fields, updated?.access_token);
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
