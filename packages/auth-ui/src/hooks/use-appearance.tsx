import type { AuthUIProps } from '../provider';
import * as SecureStore from 'expo-secure-store';
import { createContext, useContext, useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { dark, light } from '../components/auth/registration-styles';
import { useColorScheme } from '../hooks/use-color-scheme';

const key = 'app.appearance';
const web = Platform.OS === 'web';
export const appearanceLabels = { system: 'systemDefault', light: 'light', dark: 'dark' } as const;
type Preference = keyof typeof appearanceLabels;

type AppearanceState = {
  preference: Preference;
  scheme: 'dark' | 'light';
  colors: typeof light;
  select: (choice: Preference) => void;
  saveFailed: boolean;
};

const AppearanceContext = createContext<AppearanceState | null>(null);

function readPreference(): Preference {
  try {
    const value = web ? localStorage.getItem(key) : SecureStore.getItem(key);
    return value === 'light' || value === 'dark' ? value : 'system';
  } catch {
    return 'system';
  }
}

/**
 * Share the effective appearance without remounting navigation.
 * 1. Restore the local preference, deferring browser access until hydration.
 * 2. Follow the device only in system mode and match browser controls.
 * 3. Apply choices immediately even if storage is unavailable.
 */
export function AppearanceProvider({ children, theme }: Pick<AuthUIProps, 'children' | 'theme'>) {
  // STEP 1: Keep the first web render consistent with static HTML.
  const [preference, setPreference] = useState<Preference>(() => web ? 'system' : readPreference());
  const [saveFailed, setSaveFailed] = useState(false);
  useEffect(() => {
    if (web) setPreference(readPreference());
  }, []);

  // STEP 2: A manual preference overrides subsequent system changes.
  const system = useColorScheme();
  const scheme = preference === 'system' ? (system === 'dark' ? 'dark' : 'light') : preference;
  const palette = scheme === 'dark' ? dark : light;
  const colors = theme?.[scheme] ? { ...palette, ...theme[scheme] } : palette;
  useEffect(() => {
    if (web) document.documentElement.style.colorScheme = scheme;
  }, [scheme]);

  // STEP 3: Keep the selection usable when persistence fails.
  function select(choice: Preference) {
    setPreference(choice);
    try {
      if (web) localStorage.setItem(key, choice);
      else SecureStore.setItem(key, choice);
      setSaveFailed(false);
    } catch {
      setSaveFailed(true);
    }
  }

  return (
    <AppearanceContext.Provider value={{ preference, colors, scheme, select, saveFailed }}>
      {children}
    </AppearanceContext.Provider>
  );
}

export function useAppearance() {
  const value = useContext(AppearanceContext);
  if (!value) throw new Error('Missing appearance provider');
  return value;
}
