import type { CodeResponse } from '@mustafaaldhaifi/auth-types';
import type { AuthClientOptions } from './options';

import { uuid } from './request';

export type Attempt = CodeResponse & { identifier: string; resendAt: number };

// Both signup and resend issue five-minute codes, including when reusing an active code.
export const codeLifetimeMinutes = 5;

export function verificationTimes(attempt: Attempt) {
  const expiresAt = Date.parse(attempt.expire_at);
  return { expiresAt, resendAt: attempt.resendAt, closeAt: expiresAt + 3 * 60_000 };
}

function parseAttempt(data: Partial<Attempt> | null): Attempt | null {
  if (typeof data?.identifier !== 'string' ||
      (!/^\+[1-9]\d{1,14}$/.test(data.identifier) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.identifier)) ||
      typeof data.code_identifier !== 'string' || !uuid.test(data.code_identifier) ||
      typeof data.expire_at !== 'string' || !Number.isFinite(Date.parse(data.expire_at))) return null;
  // NOTE: Only legacy records lack a locally recorded cooldown.
  const resendAt = typeof data.resendAt === 'number' && Number.isFinite(data.resendAt)
    ? data.resendAt
    : Date.parse(data.expire_at) - codeLifetimeMinutes * 60_000 + 30_000;
  return { identifier: data.identifier, code_identifier: data.code_identifier, expire_at: data.expire_at, resendAt };
}

export function readAttempt(identifier: string, data: CodeResponse): Attempt {
  // NOTE: The server can reuse a code, so its expiry cannot date this response.
  const attempt = parseAttempt({ ...data, identifier, resendAt: Date.now() + 30_000 });
  if (!attempt) throw new Error('invalidVerificationResponse');
  return attempt;
}

export function createAttemptStore({ origin, storage }: AuthClientOptions) {
  const serverKey = encodeURIComponent(origin || '').replace(/%/g, '_');

  async function saveAttempt(attempt: Attempt | null, purpose: 'signup' | 'recovery' = 'signup') {
    const storageKey = purpose + '.' + serverKey;
    if (attempt) await storage.setItem(storageKey, JSON.stringify(attempt));
    else await storage.removeItem(storageKey);
  }

  /**
   * Restore only public verification metadata.
   * 1. Read the record for this server after mounting.
   * 2. Drop malformed records and attempts past the resend grace period.
   */
  async function restoreAttempt(purpose: 'signup' | 'recovery' = 'signup') {
    // STEP 1: Avoid browser storage during static rendering.
    const storageKey = purpose + '.' + serverKey;
    const raw = await storage.getItem(storageKey);
    if (!raw) return null;

    // STEP 2: Keep expired codes only during the three-minute resend window.
    let attempt = null;
    try {
      attempt = parseAttempt(JSON.parse(raw));
    } catch {
      // An incomplete write can leave invalid JSON.
    }
    if (!attempt || Date.now() >= verificationTimes(attempt).closeAt) {
      await saveAttempt(null, purpose);
      return null;
    }
    return attempt;
  }

  return { saveAttempt, restoreAttempt };
}
