import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import type { TranslationKey } from '@/constants/en';
import { errorKey } from '@/hooks/use-language';
import { useAuth } from '@/hooks/use-auth';
import { getProfile, type Profile } from '@/services/auth/profile';
import { SessionEnded } from '@/services/auth/session';

/**
 * Load account details for a focused screen.
 * 1. Optionally reuse the startup profile once, then fetch on each focus.
 * 2. End invalid sessions and keep temporary errors retryable.
 */
export function useAccountProfile(reuseStartup = false) {
  const { initialProfile, signedOut } = useAuth();
  const firstVisit = useRef(reuseStartup && !!initialProfile);
  const [profile, setProfile] = useState<Profile | null>(reuseStartup ? initialProfile : null);
  const [error, setError] = useState<TranslationKey | ''>('');
  const [retry, setRetry] = useState(0);
  // STEP 1: Skip a duplicate fetch only when startup already verified this account.
  useFocusEffect(useCallback(() => {
    if (firstVisit.current) {
      firstVisit.current = false;
      return;
    }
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
  }, [retry, signedOut]));

  return { profile, error, setError, retry: () => setRetry(value => value + 1) };
}
