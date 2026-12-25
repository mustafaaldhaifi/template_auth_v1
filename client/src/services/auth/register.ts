import * as SecureStore from 'expo-secure-store';

import { origin, request, uuid, web } from './request';

export type Signup = { first: string; last: string; email: string; password: string };
type CodeResponse = { code_identifier: string; expire_at: string };
export type Attempt = CodeResponse & { identifier: string; resendAt: number };

// Both signup and resend issue five-minute codes, including when reusing an active code.
export const codeLifetimeMinutes = 5;

export function verificationTimes(attempt: Attempt) {
  const expiresAt = Date.parse(attempt.expire_at);
  return { expiresAt, resendAt: attempt.resendAt, closeAt: expiresAt + 3 * 60_000 };
}

const storageKey = 'signup.' + encodeURIComponent(origin || '').replace(/%/g, '_');

function parseAttempt(data: Partial<Attempt> | null): Attempt | null {
  if (typeof data?.identifier !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.identifier) ||
      typeof data.code_identifier !== 'string' || !uuid.test(data.code_identifier) ||
      typeof data.expire_at !== 'string' || !Number.isFinite(Date.parse(data.expire_at))) return null;
  // NOTE: Only legacy records lack a locally recorded cooldown.
  const resendAt = typeof data.resendAt === 'number' && Number.isFinite(data.resendAt)
    ? data.resendAt
    : Date.parse(data.expire_at) - codeLifetimeMinutes * 60_000 + 30_000;
  return { identifier: data.identifier, code_identifier: data.code_identifier, expire_at: data.expire_at, resendAt };
}

export async function saveAttempt(attempt: Attempt | null) {
  if (web) {
    if (attempt) localStorage.setItem(storageKey, JSON.stringify(attempt));
    else localStorage.removeItem(storageKey);
  } else if (attempt) {
    await SecureStore.setItemAsync(storageKey, JSON.stringify(attempt));
  } else {
    await SecureStore.deleteItemAsync(storageKey);
  }
}

/**
 * Restore only public signup metadata.
 * 1. Read the record for this server after mounting.
 * 2. Drop malformed records and attempts past the resend grace period.
 */
export async function restoreAttempt() {
  // STEP 1: Avoid browser storage during static rendering.
  const raw = web ? localStorage.getItem(storageKey) : await SecureStore.getItemAsync(storageKey);
  if (!raw) return null;

  // STEP 2: Keep expired codes only during the three-minute resend window.
  let attempt = null;
  try {
    attempt = parseAttempt(JSON.parse(raw));
  } catch {
    // An incomplete write can leave invalid JSON.
  }
  if (!attempt || Date.now() >= verificationTimes(attempt).closeAt) {
    await saveAttempt(null);
    return null;
  }
  return attempt;
}

function readAttempt(identifier: string, data: CodeResponse): Attempt {
  // NOTE: The server can reuse a code, so its expiry cannot date this response.
  const attempt = parseAttempt({ ...data, identifier, resendAt: Date.now() + 30_000 });
  if (!attempt) throw new Error('استجابة غير متوقعة من خادم التسجيل.');
  return attempt;
}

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
