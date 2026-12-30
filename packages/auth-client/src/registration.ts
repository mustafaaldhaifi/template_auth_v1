import { readAttempt, type Attempt } from './attempt';
import type { SessionManager } from './session';
import type { AuthRequestSender } from './request';

export type Signup = { username?: string; first: string; last: string; identifier: string; password: string };

export type UsernameSignup = Omit<Signup, 'identifier'> & { username: string; identifier?: never };

export function createRegistration(request: AuthRequestSender, sessions: SessionManager) {
  /**
   * Register a username and accept the initial session in one request.
   * 1. Wait for rotation before submitting the contact-free form.
   * 2. Persist the ordinary login response before notifying the caller.
   */
  async function registerUsername(input: UsernameSignup, turnstile_token: string) {
    // STEP 1: Never send contact or verification fields for this operation.
    await sessions.waitForRotation();
    const data = await request('register', {
      username: input.username, first_name: input.first.trim(), last_name: input.last.trim(),
      password: input.password, turnstile_token,
    });
    // STEP 2: Keep the same native and browser storage rules as login.
    return sessions.saveSession(data);
  }

  async function register(input: Signup, turnstile_token: string): Promise<Attempt> {
    const { identifier } = input;
    const data = await request('register', {
      turnstile_token,
      ...(input.username && { username: input.username }),
      first_name: input.first.trim(),
      last_name: input.last.trim(),
      identifier,
      password: input.password,
    });
    return readAttempt(identifier, data);
  }

  async function resendCode({ identifier, code_identifier }: Attempt, turnstile_token: string) {
    const data = await request('resend-code', { identifier, code_identifier, turnstile_token });
    return readAttempt(identifier, data);
  }

  async function verifyCode({ identifier, code_identifier }: Attempt, code: string) {
    const data = await request('verify-code', { identifier, code_identifier, code });
    if (data?.success !== true) throw new Error('accountVerificationFailed');
  }

  async function requestRecovery(identifier: string, turnstile_token: string) {
    const data = await request('forgot-password', { identifier, turnstile_token });
    return readAttempt(identifier, data);
  }

  async function resetPassword(attempt: Attempt, code: string, password: string) {
    const data = await request('reset-password', {
      identifier: attempt.identifier,
      code_identifier: attempt.code_identifier,
      code,
      new_password: password,
    });
    if (data?.success !== true) throw new Error('passwordChangeFailed');
  }

  return { register, registerUsername, resendCode, verifyCode, requestRecovery, resetPassword };
}
