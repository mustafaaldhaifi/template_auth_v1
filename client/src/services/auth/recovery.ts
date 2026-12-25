import { readAttempt, type Attempt } from './attempt';
import { request } from './request';

export async function requestRecovery(email: string, turnstile_token: string) {
  const identifier = email.trim().toLowerCase();
  const data = await request('forgot-password', { email: identifier, turnstile_token });
  return readAttempt(identifier, data);
}

export async function resetPassword(attempt: Attempt, code: string, password: string) {
  const data = await request('reset-password', {
    email: attempt.identifier,
    code_identifier: attempt.code_identifier,
    code,
    new_password: password,
  });
  if (data?.success !== true) throw new Error('تعذّر تغيير كلمة المرور.');
}
