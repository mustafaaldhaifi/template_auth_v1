import { AUTH_FEATURES } from '@/constants/auth-features';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, Text, View } from 'react-native';

import { AppearanceProvider, useAppearance } from '@/hooks/use-appearance';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { LanguageProvider, useLanguage } from '@/hooks/use-language';
import { AuthContext } from '@/hooks/use-auth';
import { readSession, SessionEnded } from '@/services/auth/session';

SplashScreen.preventAutoHideAsync();

// Keep Settings mounted behind the opaque detail screens during native transitions.
const detailOptions = Platform.OS === 'web' ? {} : {
  presentation: 'transparentModal',
  animation: 'fade',
} as const;

type Session = { status: 'checking' | 'guest' | 'storageError' } | { status: 'member'; firstName: string };

export default function RootLayout() {
  return <LanguageProvider><AppearanceProvider><Navigation /></AppearanceProvider></LanguageProvider>;
}

/**
 * Resolve the session before exposing either navigation tree.
 * 1. Read local display state without contacting the server or rotating credentials.
 * 2. Keep temporary failures retryable without exposing private content.
 * 3. Remove inaccessible screens from history when access changes.
 */
function Navigation() {
  const { scheme, colors } = useAppearance();
  const { styles, t } = useLanguage();
  const isDark = scheme === 'dark';
  const [session, setSession] = useState<Session>({ status: 'checking' });
  const signedIn = useCallback((firstName: string) => setSession({ status: 'member', firstName }), []);
  const signedOut = useCallback(() => setSession({ status: 'guest' }), []);

  // STEP 1: Static rendering and the first client render share a neutral loading screen.
  useEffect(() => {
    if (session.status !== 'checking') return;
    let active = true;
    readSession().then(local => {
      if (active) setSession({ status: 'member', firstName: local.first_name });
    }).catch(cause => {
      if (!active) return;
      if (cause instanceof SessionEnded) signedOut();
      else setSession({ status: 'storageError' });
    });
    return () => { active = false; };
  }, [session.status, signedOut]);

  // STEP 2: Do not interpret a storage failure as a logout.
  const waiting = session.status === 'checking' || session.status === 'storageError';
  const member = session.status === 'member';
  const fallback = (
    <View style={{ flex: 1, backgroundColor: colors.canvas, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 }}>
      {session.status === 'checking' ? (
        <ActivityIndicator size="large" accessibilityLabel={t('checkingSession')} color={colors.accent} />
      ) : (
        <>
          <Text accessibilityRole="alert" style={[styles.subtitle, { color: colors.ink }]}>{t('sessionReadFailed')}</Text>
          <Pressable accessibilityRole="button" onPress={() => setSession({ status: 'checking' })}
            style={[styles.button, { backgroundColor: colors.accent, paddingHorizontal: 28 }]}>
            <Text style={[styles.buttonText, { color: colors.surface }]}>{t('retry')}</Text>
          </Pressable>
        </>
      )}
    </View>
  );

  // STEP 3: Redirect within the root stack so protected tabs never mount for guests.
  return (
    <ThemeProvider value={isDark ? DarkTheme : DefaultTheme}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <AnimatedSplashOverlay />
      {waiting ? fallback : (
        <AuthContext.Provider value={{ firstName: member ? session.firstName : '', signedIn, signedOut }}>
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.canvas } }}>
            <Stack.Protected guard={member} redirectTo="(auth)">
              <Stack.Screen name="(tabs)" />
              <Stack.Screen name="profile" options={detailOptions} />
              <Stack.Protected guard={AUTH_FEATURES.sessionManagement}>
                <Stack.Screen name="sessions" options={detailOptions} />
              </Stack.Protected>
            </Stack.Protected>
            <Stack.Protected guard={!member} redirectTo="(tabs)">
              <Stack.Screen name="(auth)" />
            </Stack.Protected>
          </Stack>
        </AuthContext.Provider>
      )}
    </ThemeProvider>
  );
}
