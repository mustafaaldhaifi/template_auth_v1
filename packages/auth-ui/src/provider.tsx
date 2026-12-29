import { createAuthConfig, type AuthFeatures } from '@mustafaaldhaifi/auth-config';
import { createContext, useContext, useMemo, type ReactNode } from 'react';

import type { light } from './components/auth/registration-styles';
import type { TranslationKey } from './constants/en';
import { AppearanceProvider } from './hooks/use-appearance';
import { LanguageProvider } from './hooks/use-language';

export type AuthUIProps = {
  children: ReactNode;
  features?: Partial<AuthFeatures>;
  theme?: Partial<Record<'light' | 'dark', Partial<typeof light>>>;
  messages?: Partial<Record<'ar' | 'en', Partial<Record<TranslationKey, string>>>>;
  logo?: ReactNode;
};

const Features = createContext(createAuthConfig());
const Logo = createContext<ReactNode>(undefined);
export const useAuthFeatures = () => useContext(Features);

export function AuthLogo({ children }: { children: ReactNode }) {
  return useContext(Logo) ?? children;
}

export function AuthUIProvider({ children, features, theme, messages, logo }: AuthUIProps) {
  const policy = useMemo(() => createAuthConfig(features), [features]);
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
