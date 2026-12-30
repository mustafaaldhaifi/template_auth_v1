import { AUTH_ERRORS } from '@mustafaaldhaifi/auth-types';
import { useAuthFeatures } from '../provider';
import { usePhoneDraft } from '../components/auth/ContactField';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { TranslationKey } from '../constants/en';
import { errorKey } from '../hooks/use-language';
import {
  restoreAttempt, saveAttempt, verificationTimes, type Attempt, requestRecovery,
  resetPassword, ApiError,
} from '../services/auth';
import { useTurnstile } from './use-turnstile';

type Operation = 'send' | 'reset' | 'change';

/**
 * Manage recovery without persisting the code or password.
 * 1. Restore an enabled recovery record and clear secrets on blur.
 * 2. Track resend and expiration independently of the challenge.
 * 3. Serialize recovery actions for the selected contact.
 */
export function useRecovery() {
  const { AUTH_FEATURES, contactEnabled } = useAuthFeatures();
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [ready, setReady] = useState(false);
  const draft = usePhoneDraft();
  const [preferPhone, setByPhone] = useState(!AUTH_FEATURES.emailLogin);
  const byPhone = AUTH_FEATURES.phoneLogin && (preferPhone || (!AUTH_FEATURES.emailLogin));
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState<TranslationKey | ''>('');
  const [notice, setNotice] = useState<TranslationKey | ''>('');
  const [busy, setBusy] = useState<Operation | null>(null);
  const [now, setNow] = useState(Date.now);
  const [retryAt, setRetryAt] = useState(0);
  const [complete, setComplete] = useState(false);
  const pending = useRef(false);
  const focused = useRef(false);

  // STEP 1: Restore metadata after hydration, never during the static web render.
  const clearSecrets = useCallback(() => {
    setCode('');
    setPassword('');
    setConfirmation('');
  }, []);
  useFocusEffect(useCallback(() => {
    focused.current = true;
    setNow(Date.now());
    return () => {
      focused.current = false;
      clearSecrets();
    };
  }, [clearSecrets]));
  useEffect(() => {
    let active = true;
    restoreAttempt('recovery').then(saved => {
      if (active && saved && contactEnabled(saved.identifier.startsWith('+') ? 'phone' : 'email')) {
        setAttempt(saved);
        if (/^\+\d+$/.test(saved.identifier)) setByPhone(true);
        else setEmail(saved.identifier);
      }
    }).catch(() => {
      if (active) setError('recoveryRestoreFailed');
    }).finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, [contactEnabled]);

  // STEP 2: Use absolute deadlines so a reload cannot restart the cooldown.
  const resendAt = Math.max(attempt?.resendAt ?? 0, retryAt);
  const remaining = Math.max(0, Math.ceil((resendAt - now) / 1000));
  const expired = !!attempt && now >= Date.parse(attempt.expire_at);
  const ticking = !!attempt || remaining > 0;
  useEffect(() => {
    if (!ticking || complete) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [ticking, complete]);
  useEffect(() => {
    if (!attempt || busy) return;
    const deadline = verificationTimes(attempt).closeAt;
    // NOTE: Replacing an attempt or starting an operation cancels its deadline.
    const timer = setTimeout(() => {
      if (pending.current) return;
      clearSecrets();
      setAttempt(null);
      setNotice('');
      setError('recoveryRequestExpired');
      void saveAttempt(null, 'recovery').catch(() => setError('previousRequestDeleteFailed'));
    }, Math.max(0, deadline - Date.now()));
    return () => clearTimeout(timer);
  }, [attempt, busy, clearSecrets]);
  useEffect(() => {
    if (!complete || !focused.current) return;
    const timer = setTimeout(() => {
      if (focused.current) router.dismissTo('/login');
    }, 1300);
    return () => clearTimeout(timer);
  }, [complete]);

  // STEP 3: Sending mail requires Turnstile. Resetting the password never waits for it.
  const identifier = attempt?.identifier ?? (byPhone ? draft.number : email.trim().toLowerCase());
  const showChallenge = ready && !complete && (!attempt || !remaining);
  const verification = useTurnstile(showChallenge && busy !== 'send' ? 'forgot-password' : null);

  /**
   * Execute a single form action.
   * 1. Recheck deadlines and validate the current step.
   * 2. Submit only the fields for the chosen operation.
   * 3. Persist the new public state, preserving a successful reset on storage failure.
   * 4. Report rejected requests and release the submission lock.
   */
  async function run(operation: Operation) {
    // STEP 1: Prevent overlapping changes even before the button rerenders.
    if (pending.current || !ready || complete) return;
    if (operation === 'send') {
      if (Date.now() < resendAt || !verification.ready) return;
      if (!identifier) return setError(byPhone ? 'invalidPhone' : 'invalidEmail');
      if (!attempt && !byPhone && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError('invalidEmail');
    } else if (operation === 'reset') {
      if (!attempt || Date.now() >= Date.parse(attempt.expire_at)) return setError('codeExpired');
      if (code.length !== 6) return setError('sixDigitCodeRequired');
      if (password.length < 8 || !password.trim()) return setError('passwordTooShort');
      if (password !== confirmation) return setError('passwordMismatch');
    }
    pending.current = true;
    setBusy(operation);
    setNotice('');
    setError('');
    try {
      // STEP 2: Keep the same identifier for resends and replace the previous code ID.
      let next: Attempt | null = null;
      if (operation === 'send') {
        next = await requestRecovery(identifier, verification.consume());
        setCode('');
        setNow(Date.now());
        if (attempt) setNotice('newCodeRequested');
      } else {
        if (operation === 'reset' && attempt) await resetPassword(attempt, code, password);
        clearSecrets();
      }

      // STEP 3: Never repeat a successful password change because local storage failed.
      setAttempt(next);
      await saveAttempt(next, 'recovery').catch(() => {
        setError(next ? 'recoverySaveFailed' : 'recoveryDeleteFailed');
      });
      if (operation === 'reset') setComplete(true);
    } catch (cause) {
      // STEP 4: A server cooldown can also originate on another device.
      if (cause instanceof ApiError && cause.code === AUTH_ERRORS.RECOVERY_COOLDOWN) {
        setNow(Date.now());
        setRetryAt(Date.now() + 30000);
      }
      setError(errorKey(cause, 'requestFailed'));
    } finally {
      pending.current = false;
      setBusy(null);
    }
  }

  return {
    draft, byPhone, setByPhone, ready, attempt, complete, error, notice, busy, expired, remaining, run,
    email, setEmail, code, setCode, password, setPassword, confirmation, setConfirmation,
    clearError: () => setError(''), inline: showChallenge ? verification.inline : null,
    canSend: !busy && !remaining && verification.ready,
  };
}
