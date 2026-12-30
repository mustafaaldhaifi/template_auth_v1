import { createAuthConfig, type AuthFeatures } from '@mustafaaldhaifi/auth-config';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { ActivityIndicator, AppState } from 'react-native';

import { VersionVisibility } from './version';
import { getAuthConfig } from './services/auth';
import type { light } from './components/auth/registration-styles';
import type { TranslationKey } from './constants/en';
import { AppearanceProvider } from './hooks/use-appearance';
import { LanguageProvider } from './hooks/use-language';

export type AuthUIProps = {
  children: ReactNode;
  /** Explicit local policy for existing hosts. Omit to follow the server. */
  features?: Partial<AuthFeatures>;
  legacyFeatures?: Partial<AuthFeatures>;
  theme?: Partial<Record<'light' | 'dark', Partial<typeof light>>>;
  messages?: Partial<Record<'ar' | 'en', Partial<Record<TranslationKey, string>>>>;
  logo?: ReactNode;
  /** Display the auth-ui package version on web only. Defaults to true. */
  showVersion?: boolean;
};

const Features = createContext(createAuthConfig());
const Logo = createContext<ReactNode>(undefined);
export const useAuthFeatures = () => useContext(Features);

export function AuthLogo({ children }: { children: ReactNode }) {
  return useContext(Logo) ?? children;
}

const unavailable = createAuthConfig({
  registration: false, emailLogin: false, phoneLogin: false, googleLogin: false,
  forgotPassword: false, accountDeletion: false, accountRestoration: false, sessionManagement: false,
}).AUTH_FEATURES;

/**
 * Bind auth screens and host navigation to a common policy.
 * 1. Skip remote reads for explicit local settings.
 * 2. Refresh on mount and foreground; retry a first offline launch.
 * 3. Wait for a snapshot before rendering, using legacy settings only on missing routes.
 */
export function AuthUIProvider({ children, features, legacyFeatures, theme, messages, logo, showVersion = true }: AuthUIProps) {
  // STEP 1: Local overrides preserve pre-1.2 behavior.
  const local = features !== undefined;
  const [remote, setRemote] = useState<AuthFeatures | null>();
  useEffect(() => {
    if (local) return;
    // STEP 2: Ignore late responses after unmount or a switch to local mode.
    let active = true;
    let retry: ReturnType<typeof setTimeout> | undefined;
    function refresh() {
      clearTimeout(retry);
      getAuthConfig().then(snapshot => {
        if (active) setRemote(snapshot);
      }).catch(() => {
        if (!active) return;
        setRemote(previous => previous === undefined ? unavailable : previous);
        retry = setTimeout(refresh, 30000);
      });
    }
    refresh();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') refresh();
    });
    return () => {
      active = false;
      clearTimeout(retry);
      subscription.remove();
    };
  }, [local]);

  // STEP 3: Never flash default-on controls while the first request is pending.
  const selected = features ?? remote ?? legacyFeatures;
  const policy = useMemo(() => createAuthConfig(selected), [selected]);
  if (!local && remote === undefined) return <ActivityIndicator />;
  return (
    <Features.Provider value={policy}>
      <Logo.Provider value={logo}>
        <LanguageProvider messages={messages}>
          <VersionVisibility.Provider value={showVersion}>
            <AppearanceProvider theme={theme}>{children}</AppearanceProvider>
          </VersionVisibility.Provider>
        </LanguageProvider>
      </Logo.Provider>
    </Features.Provider>
  );
}
