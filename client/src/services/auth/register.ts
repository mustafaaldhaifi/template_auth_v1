import { readAttempt, type Attempt } from './attempt';
import { request } from './request';

export { codeLifetimeMinutes, restoreAttempt, saveAttempt, verificationTimes, type Attempt } from './attempt';

export type Signup = { first: string; last: string; email: string; password: string };

export async function register(input: Signup, turnstile_token: string): Promise<Attempt> {
  const identifier = input.email.trim().toLowerCase();
  const data = await request('register', {
    turnstile_token,
    first_name: input.first.trim(),
    last_name: input.last.trim(),
    identifier,
    password: input.password,
  });
  return readAttempt(identifier, data);
}

export async function resendCode({ identifier, code_identifier }: Attempt, turnstile_token: string) {
  const data = await request('resend-code', { identifier, code_identifier, turnstile_token });
  return readAttempt(identifier, data);
}

export async function verifyCode({ identifier, code_identifier }: Attempt, code: string) {
  const data = await request('verify-code', { identifier, code_identifier, code });
  if (data?.success !== true) throw new Error('تعذّر تأكيد الحساب. حاول مجددًا.');
}
