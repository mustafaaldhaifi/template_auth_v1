import { request } from './request';
import { clearSession, readSession, SessionEnded, waitForRotation } from './session';

/**
 * End the current session without removing the installation ID.
 * 1. Wait for rotation and read the current credentials.
 * 2. Revoke the session before clearing native storage.
 */
export async function logout() {
  // STEP 1: Treat a missing native session as already signed out.
  await waitForRotation();
  let session;
  try {
    session = await readSession();
  } catch (error) {
    if (error instanceof SessionEnded) return clearSession();
    throw error;
  }

  // STEP 2: Preserve credentials on failure so logout can be retried.
  const result = await request('logout', {}, session?.access_token);
  if (result?.success !== true) throw new Error('تعذّر تأكيد تسجيل الخروج.');
  await clearSession();
}
