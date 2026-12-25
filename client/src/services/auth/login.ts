import { request } from './request';
import { saveSession, waitForRotation } from './session';

/**
 * Sign in on the current installation.
 * 1. Wait for pending rotation and submit credentials with the challenge token.
 * 2. Accept the new session before navigating home.
 */
export async function login(email: string, password: string, turnstile_token: string) {
  // STEP 1: Avoid a late refresh overwriting the new login.
  await waitForRotation();
  const data = await request('login', { identifier: email.trim().toLowerCase(), password, turnstile_token });

  // STEP 2: Share the same storage format as token rotation.
  await saveSession(data);
}
