import type { LoginFields, Restoration } from '@mustafaaldhaifi/auth-types';
import type { AuthRequestSender } from './request';
import { SessionEnded, type SessionManager } from './session';

export function createLogin(request: AuthRequestSender, sessions: SessionManager) {
  const { readSession, clearSession, saveSession, waitForRotation } = sessions;

  async function login(identifier: string, password: string, turnstile_token: string) {
    return submitLogin({ identifier, password, turnstile_token });
  }

  function loginWithGoogle(id_token: string, source: 'login' | 'register', turnstile_token: string, link_password?: string, username?: string) {
    return submitLogin({ provider: 'google', id_token, source, turnstile_token, link_password, ...(username && { username }) });
  }

  function restoreAccount(confirmation: Restoration, turnstile_token: string) {
    // NOTE: Preserve the original deadline including PostgreSQL microseconds.
    return submitLogin({ ...confirmation, action: 'restore_account', turnstile_token });
  }

  /**
   * Sign in on the current installation.
   * 1. Wait for pending rotation and submit credentials with the challenge token.
   * 2. Save the session and return its local greeting before navigating home.
   */
  async function submitLogin(fields: LoginFields) {
    // STEP 1: Avoid a late refresh overwriting the new login.
    await waitForRotation();
    const data = await request('login', fields);

    // STEP 2: Share the same storage format as token rotation.
    return saveSession(data);
  }

  /**
   * End the current session without removing the installation ID.
   * 1. Wait for rotation and read the current credentials.
   * 2. Revoke the session before clearing local storage.
   */
  async function logout() {
    // STEP 1: Treat a missing local session as already signed out.
    await waitForRotation();
    let session;
    try {
      session = await readSession();
    } catch (error) {
      if (error instanceof SessionEnded) return clearSession();
      throw error;
    }

    // STEP 2: Preserve credentials on failure so logout can be retried.
    const result = await request('logout', {}, session.tokens?.access_token);
    if (result?.success !== true) throw new Error('logoutConfirmationFailed');
    await clearSession();
  }

  return { login, loginWithGoogle, restoreAccount, logout };
}
