import { useState, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

const web = Platform.OS === 'web';
const fallback = () => 'system' as const;

function subscribe(notify: () => void) {
  if (!web) return () => {};
  window.addEventListener('storage', notify);
  return () => window.removeEventListener('storage', notify);
}

/** Keep static HTML stable and let a manual choice survive a failed storage write. */
export function useStoredPreference<T extends string>(read: () => T) {
  const stored = useSyncExternalStore<T | 'system'>(subscribe, web ? read : fallback, fallback);
  const [selection, select] = useState<T | undefined>(() => web ? undefined : read());
  return [selection ?? stored, select] as const;
}
