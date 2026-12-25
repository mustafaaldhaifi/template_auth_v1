import { request } from './request';
import { saveSession, waitForRotation } from './session';

/**
 * Sign in on the current installation.
 * 1. Let any previous rotation settle before replacing credentials.
 * 2. Accept the new session before navigating home.
 */
export async function login(email: string, password: string) {
  // STEP 1: Avoid a late refresh overwriting the new login.
  await waitForRotation();
  const data = await request('login', { identifier: email.trim().toLowerCase(), password });

  // STEP 2: Share the same storage format as token rotation.
  await saveSession(data);
}
