import { useEffect, useRef, useState } from 'react';
import { useTurnstile } from './use-turnstile';

import {
  register, resendCode, restoreAttempt, saveAttempt, verificationTimes, verifyCode, type Attempt, type Signup,
} from '@/services/auth/register';

type Action = { type: 'register'; input: Signup } | { type: 'verify'; code: string }
  | { type: 'resend' } | { type: 'cancel' };

/**
 * Manage signup and verification on one screen.
 * 1. Restore the saved attempt before showing the form.
 * 2. Serialize actions and expose their current status.
 */
export function useRegister() {
  // STEP 1: Never read localStorage during server rendering.
  const [ready, setReady] = useState(false);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [complete, setComplete] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    restoreAttempt()
      .then(saved => { if (active) setAttempt(saved); })
      .catch(() => { if (active) setError('تعذّر استعادة محاولة التسجيل.'); })
      .finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, []);

  // STEP 2: A synchronous lock also covers taps before the next render.
  const pending = useRef(false);
  const [loading, setLoading] = useState(false);
  const { challenge, dialog } = useTurnstile();

  /**
   * Transition between registration, verification and completion.
   * 1. Guard against duplicates and recheck deadlines before sending.
   * 2. Challenge signup and resend only, then update the saved attempt.
   * 3. Keep the current step on request failure and unlock the controls.
   */
  async function run(action: Action) {
    // STEP 1: Only an active attempt can be verified, resent or cancelled.
    if (!ready || pending.current || complete) return;
    if (action.type === 'register' ? attempt : !attempt) return;
    if (attempt) {
      const { resendAt, expiresAt, closeAt } = verificationTimes(attempt);
      const now = Date.now();
      if (now >= closeAt) action = { type: 'cancel' };
      if (action.type === 'resend' && now < resendAt) return;
      if (action.type === 'verify' && now >= expiresAt) return;
    }
    pending.current = true;
    setLoading(true);
    setError('');

    // STEP 2: Request fresh tokens only for actions that send an email.
    try {
      let next: Attempt | null = null;
      if (action.type === 'register') next = await register(action.input, await challenge('register'));
      else if (attempt && action.type === 'resend') {
        const token = await challenge('resend-code');
        if (Date.now() < verificationTimes(attempt).closeAt) next = await resendCode(attempt, token);
      } else if (attempt && action.type === 'verify') await verifyCode(attempt, action.code);

      await saveAttempt(next).catch(() => {
        setError(next ? 'تعذّر حفظ المحاولة. لا تحدّث الصفحة.' : 'تعذّر حذف المحاولة من الجهاز.');
      });
      setAttempt(next);
      setComplete(action.type === 'verify');
    } catch (cause) {
      // STEP 3: Preserve the previous attempt so the user can retry.
      setError(cause instanceof Error ? cause.message : 'تعذّر إتمام الطلب.');
    } finally {
      pending.current = false;
      setLoading(false);
    }
  }

  return { ready, loading, error, attempt, complete, setComplete, run, dialog, reset: () => setError('') };
}
