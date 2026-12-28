import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import type { TranslationKey } from '@/constants/en';
import { errorKey } from '@/hooks/use-language';
import { useAuth } from '@/hooks/use-auth';
import { getProfile, type Profile } from '@/services/auth/profile';
import { SessionEnded } from '@/services/auth/session';

/**
 * Load account details for a focused screen.
 * 1. Request up-to-date details only while the profile screen is focused.
 * 2. End invalid sessions and keep temporary errors retryable.
 */
export function useAccountProfile() {
  const { signedOut } = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState<TranslationKey | ''>('');
  const [retry, setRetry] = useState(0);
  // STEP 1: Handle both first focus and explicit retries.
  useFocusEffect(useCallback(() => {
    let active = true;
    setProfile(null);
    setError('');
    getProfile().then(data => {
      if (active) setProfile(data);
    }).catch(cause => {
      // STEP 2: A temporary connection failure must not sign the user out.
      if (!active) return;
      if (cause instanceof SessionEnded) signedOut();
      else setError(errorKey(cause, 'profileLoadFailed'));
    });
    // NOTE: Keep the outgoing screen intact until its transition finishes.
    return () => { active = false; };
    // The retry counter intentionally re-runs the focus effect after an error.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retry, signedOut]));

  return { profile, error, setError, retry: () => setRetry(value => value + 1) };
}
