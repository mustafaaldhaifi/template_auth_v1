import { readAttempt, type Attempt } from './attempt';
import { request } from './request';

export async function requestRecovery(identifier: string, turnstile_token: string) {
  const data = await request('forgot-password', { identifier, turnstile_token });
  return readAttempt(identifier, data);
}

export async function resetPassword(attempt: Attempt, code: string, password: string) {
  const data = await request('reset-password', {
    identifier: attempt.identifier,
    code_identifier: attempt.code_identifier,
    code,
    new_password: password,
  });
  if (data?.success !== true) throw new Error('passwordChangeFailed');
}
