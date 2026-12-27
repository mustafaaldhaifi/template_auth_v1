import { request } from './request';
import { saveSession, waitForRotation } from './session';

export async function login(identifier: string, password: string, turnstile_token: string) {
  return submitLogin({ identifier, password, turnstile_token });
}

export function loginWithGoogle(id_token: string, source: 'login' | 'register', turnstile_token: string, link_password?: string) {
  return submitLogin({ provider: 'google', id_token, source, turnstile_token, link_password });
}

/**
 * Sign in on the current installation.
 * 1. Wait for pending rotation and submit credentials with the challenge token.
 * 2. Save the session and return its local greeting before navigating home.
 */
async function submitLogin(fields: Record<string, unknown>) {
  // STEP 1: Avoid a late refresh overwriting the new login.
  await waitForRotation();
  const data = await request('login', fields);

  // STEP 2: Share the same storage format as token rotation.
  return saveSession(data);
}
