import { createContext, useContext, useMemo, type ReactNode } from 'react';

import type { light } from './components/auth/registration-styles';
import type { TranslationKey } from './constants/en';
import { AppearanceProvider } from './hooks/use-appearance';
import { LanguageProvider } from './hooks/use-language';

const defaults = {
  registration: true, emailLogin: true, phoneLogin: true, googleLogin: true,
  forgotPassword: true, accountDeletion: true, accountRestoration: true, sessionManagement: true,
};

export type AuthUIProps = {
  children: ReactNode;
  features?: Partial<typeof defaults>;
  theme?: Partial<Record<'light' | 'dark', Partial<typeof light>>>;
  messages?: Partial<Record<'ar' | 'en', Partial<Record<TranslationKey, string>>>>;
  logo?: ReactNode;
};

function resolveFeatures(features?: AuthUIProps['features']) {
  const AUTH_FEATURES = { ...defaults, ...features };
  const passwordEnabled = AUTH_FEATURES.emailLogin || AUTH_FEATURES.phoneLogin;
  return {
    AUTH_FEATURES, passwordEnabled,
    registrationEnabled: AUTH_FEATURES.registration && (passwordEnabled || AUTH_FEATURES.googleLogin),
    recoveryEnabled: AUTH_FEATURES.forgotPassword && passwordEnabled,
    contactEnabled: (type: 'email' | 'phone') => type === 'phone' ? AUTH_FEATURES.phoneLogin : AUTH_FEATURES.emailLogin,
  };
}

const Features = createContext(resolveFeatures());
const Logo = createContext<ReactNode>(undefined);
export const useAuthFeatures = () => useContext(Features);

export function AuthLogo({ children }: { children: ReactNode }) {
  return useContext(Logo) ?? children;
}

export function AuthUIProvider({ children, features, theme, messages, logo }: AuthUIProps) {
  const policy = useMemo(() => resolveFeatures(features), [features]);
  return (
    <Features.Provider value={policy}>
      <Logo.Provider value={logo}>
        <LanguageProvider messages={messages}>
          <AppearanceProvider theme={theme}>{children}</AppearanceProvider>
        </LanguageProvider>
      </Logo.Provider>
    </Features.Provider>
  );
}
