import { useAuthFeatures } from '../provider';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from './use-auth';
import { useTurnstile } from './use-turnstile';

import type { TranslationKey } from '../constants/en';
import { errorKey } from '../hooks/use-language';
import {
  register, registerUsername, resendCode, restoreAttempt, saveAttempt, verificationTimes, verifyCode,
  type Attempt, type Signup, type UsernameSignup,
} from '../services/auth';

type Action = { type: 'register'; input: Signup | UsernameSignup } | { type: 'verify'; code: string }
  | { type: 'resend' } | { type: 'cancel' };

/**
 * Manage signup and verification on one screen.
 * 1. Restore an enabled contact attempt before showing the form.
 * 2. Serialize registration and verification actions.
 */
export function useRegister() {
  const { signedIn } = useAuth();
  const { AUTH_FEATURES, contactEnabled, usernameOnly } = useAuthFeatures();
  // STEP 1: Never read localStorage during server rendering.
  const [ready, setReady] = useState(false);
  const [savedAttempt, setAttempt] = useState<Attempt | null>(null);
  const attempt = savedAttempt && contactEnabled(savedAttempt.identifier.startsWith('+') ? 'phone' : 'email')
    ? savedAttempt : null;
  const [complete, setComplete] = useState(false);
  const [error, setError] = useState<TranslationKey | ''>('');
  useEffect(() => {
    let active = true;
    (usernameOnly ? Promise.resolve(null) : restoreAttempt())
      .then(saved => { if (active && saved && contactEnabled(saved.identifier.startsWith('+') ? 'phone' : 'email')) setAttempt(saved); })
      .catch(() => { if (active) setError('registrationRestoreFailed'); })
      .finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, [contactEnabled, usernameOnly]);

  // STEP 2: A synchronous lock also covers taps before the next render.
  const pending = useRef(false);
  const [loading, setLoading] = useState(false);
  const [preferPhone, setByPhone] = useState(!AUTH_FEATURES.emailLogin);
  const byPhone = AUTH_FEATURES.phoneLogin && (preferPhone || (!AUTH_FEATURES.emailLogin));
  const verification = useTurnstile(!ready || complete || loading ? null : attempt ? 'resend-code' : 'register');

  /**
   * Transition between registration, verification and completion.
   * 1. Skip duplicate requests, then recheck deadlines.
   * 2. Sign in immediately for username-only signup or update the verification attempt.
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

    // STEP 2: Both registration modes require a fresh challenge.
    try {
      let next: Attempt | null = null;
      if (action.type === 'register') {
        if (action.input.identifier === undefined) {
          const firstName = await registerUsername(action.input, verification.consume());
          await saveAttempt(null).catch(() => {});
          signedIn(firstName);
          return;
        }
        next = await register(action.input, verification.consume());
      } else if (attempt && action.type === 'resend') {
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
