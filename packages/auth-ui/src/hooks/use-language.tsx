import type { AuthUIProps } from '../provider';
import * as SecureStore from 'expo-secure-store';
import { createContext, useContext, useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';

import { localizedStyles } from '../components/auth/registration-styles';
import { ar } from '../constants/ar';
import { en, type TranslationKey } from '../constants/en';

const translations = { ar, en };

const key = 'app.language';
const web = Platform.OS === 'web';
export const languageLabels = { ar: 'arabicLanguage', en: 'englishLanguage', system: 'systemDefault' } as const;
type Preference = keyof typeof languageLabels;
type Language = Exclude<Preference, 'system'>;

export function errorKey(cause: unknown, fallback: TranslationKey): TranslationKey {
  if (cause instanceof Error && Object.hasOwn(en, cause.message)) return cause.message as TranslationKey;
  return fallback;
}

function systemLanguage(): Language {
  const locale = web ? navigator.language : Intl.DateTimeFormat().resolvedOptions().locale;
  return /^ar([-_]|$)/i.test(locale) ? 'ar' : 'en';
}

function readLanguage(): Preference {
  try {
    const value = web ? localStorage.getItem(key) : SecureStore.getItem(key);
    return value === 'ar' || value === 'en' ? value : 'system';
  } catch {
    return 'system';
  }
}

type LanguageState = {
  language: Language;
  preference: Preference;
  rtl: boolean;
  styles: typeof localizedStyles.ar;
  t: (key: TranslationKey, count?: number) => string;
  select: (choice: Preference) => void;
  saveFailed: boolean;
};

const LanguageContext = createContext<LanguageState | null>(null);

/**
 * Keep translations and direction in sync without resetting navigation.
 * 1. Restore the preference after hydration and observe system changes.
 * 2. Resolve a supported language and update document metadata.
 * 3. Apply the selection even when local storage is unavailable.
 */
export function LanguageProvider({ children, messages }: Pick<AuthUIProps, 'children' | 'messages'>) {
  const [system, setSystem] = useState<Language>(() => web ? 'en' : systemLanguage());
  const [preference, setPreference] = useState<Preference>(() => web ? 'system' : readLanguage());
  const [saveFailed, setSaveFailed] = useState(false);

  // STEP 1: Browsers notify directly. Mobile settings may change while the app is in the background.
  useEffect(() => {
    const refresh = () => setSystem(systemLanguage());
    if (web) {
      setPreference(readLanguage());
      refresh();
      window.addEventListener('languagechange', refresh);
      return () => window.removeEventListener('languagechange', refresh);
    }
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') refresh();
    });
    return () => subscription.remove();
  }, []);

  // STEP 2: Resolve display keys from the selected dictionary, leaving account data untouched.
  const language = preference === 'system' ? system : preference;
  const rtl = language === 'ar';
  useEffect(() => {
    if (!web) return;
    document.documentElement.lang = language;
    document.documentElement.dir = rtl ? 'rtl' : 'ltr';
  }, [language, rtl]);

  function t(key: TranslationKey, count?: number) {
    const text = messages?.[language]?.[key] ?? translations[language][key];
    return count === undefined ? text : text.replace('{count}', String(count));
  }

  // STEP 3: Save the preference itself so system mode remains automatic.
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
    <LanguageContext.Provider value={{ language, preference, rtl, styles: localizedStyles[language], t, select, saveFailed }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const value = useContext(LanguageContext);
  if (!value) throw new Error('Missing language provider');
  return value;
}
