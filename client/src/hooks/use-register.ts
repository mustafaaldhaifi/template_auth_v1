import { useEffect, useRef, useState } from 'react';
import { useTurnstile } from './use-turnstile';

import type { TranslationKey } from '@/constants/en';
import { errorKey } from '@/hooks/use-language';
import {
  register, resendCode, restoreAttempt, saveAttempt, verificationTimes, verifyCode, type Attempt, type Signup,
} from '@/services/auth/register';

type Action = { type: 'register'; input: Signup } | { type: 'verify'; code: string }
  | { type: 'resend' } | { type: 'cancel' };

/**
 * Manage signup and verification on one screen.
 * 1. Restore the saved attempt before showing the form.
 * 2. Pause requests in phone mode and serialize email actions.
 */
export function useRegister() {
  // STEP 1: Never read localStorage during server rendering.
  const [ready, setReady] = useState(false);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [complete, setComplete] = useState(false);
  const [error, setError] = useState<TranslationKey | ''>('');
  useEffect(() => {
    let active = true;
    restoreAttempt()
      .then(saved => { if (active) setAttempt(saved); })
      .catch(() => { if (active) setError('registrationRestoreFailed'); })
      .finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, []);

  // STEP 2: A synchronous lock also covers taps before the next render.
  const pending = useRef(false);
  const [loading, setLoading] = useState(false);
  const [byPhone, setByPhone] = useState(false);
  const verification = useTurnstile(byPhone || !ready || complete || loading ? null : attempt ? 'resend-code' : 'register');

  /**
   * Transition between registration, verification and completion.
   * 1. Skip phone mode and duplicate requests, then recheck deadlines.
   * 2. Challenge signup and resend only, then update the saved attempt.
   * 3. Keep the current step on request failure and unlock the controls.
   */
  async function run(action: Action) {
    // STEP 1: Only an active attempt can be verified, resent or cancelled.
    if (byPhone || !ready || pending.current || complete) return;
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

    // STEP 2: Consume preloaded tokens only for actions that send an email.
    try {
      let next: Attempt | null = null;
      if (action.type === 'register') next = await register(action.input, verification.consume());
      else if (attempt && action.type === 'resend') {
        next = await resendCode(attempt, verification.consume());
      } else if (attempt && action.type === 'verify') await verifyCode(attempt, action.code);

      await saveAttempt(next).catch(() => {
        setError(next ? 'registrationSaveFailed' : 'registrationDeleteFailed');
      });
      setAttempt(next);
      setComplete(action.type === 'verify');
    } catch (cause) {
      // STEP 3: Preserve the previous attempt so the user can retry.
      setError(errorKey(cause, 'requestFailed'));
    } finally {
      pending.current = false;
      setLoading(false);
    }
  }

  return { byPhone, setByPhone, ready, loading, error, attempt, complete, setComplete, run, verification, reset: () => setError('') };
}
