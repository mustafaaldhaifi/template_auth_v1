import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, Text, View } from 'react-native';

import { AppearanceProvider, useAppearance } from '@/hooks/use-appearance';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { LanguageProvider, useLanguage } from '@/hooks/use-language';
import { AuthContext } from '@/hooks/use-auth';
import { getProfile, type Profile } from '@/services/auth/profile';
import { SessionEnded } from '@/services/auth/session';

SplashScreen.preventAutoHideAsync();

// Keep Settings mounted behind the opaque detail screens during native transitions.
const detailOptions = Platform.OS === 'web' ? {} : {
  presentation: 'transparentModal',
  animation: 'fade',
} as const;

type Session = { status: 'checking' | 'guest' | 'offline' } | { status: 'member'; profile: Profile | null };

export default function RootLayout() {
  return <LanguageProvider><AppearanceProvider><Navigation /></AppearanceProvider></LanguageProvider>;
}

/**
 * Resolve the session before exposing either navigation tree.
 * 1. Reuse the protected profile request and its automatic token refresh.
 * 2. Keep temporary failures retryable without exposing private content.
 * 3. Remove inaccessible screens from history on authentication changes.
 */
function Navigation() {
  const { scheme, colors } = useAppearance();
  const { styles, t } = useLanguage();
  const isDark = scheme === 'dark';
  const [session, setSession] = useState<Session>({ status: 'checking' });
  const signedIn = useCallback(() => setSession({ status: 'member', profile: null }), []);
  const signedOut = useCallback(() => setSession({ status: 'guest' }), []);

  // STEP 1: Static rendering and the first client render share a neutral loading screen.
  useEffect(() => {
    if (session.status !== 'checking') return;
    let active = true;
    getProfile().then(profile => {
      if (active) setSession({ status: 'member', profile });
    }).catch(cause => {
      if (!active) return;
      if (cause instanceof SessionEnded) signedOut();
      else setSession({ status: 'offline' });
    });
    return () => { active = false; };
  }, [session.status, signedOut]);

  // STEP 2: Do not interpret a network failure as a logout.
  const waiting = session.status === 'checking' || session.status === 'offline';
  const member = session.status === 'member';
  const fallback = (
    <View style={{ flex: 1, backgroundColor: colors.canvas, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 }}>
      {session.status === 'checking' ? (
        <ActivityIndicator size="large" accessibilityLabel={t('جارٍ التحقق من الجلسة')} color={colors.accent} />
      ) : (
        <>
          <Text accessibilityRole="alert" style={[styles.subtitle, { color: colors.ink }]}>{t('تعذّر التحقق من الجلسة.')}</Text>
          <Pressable accessibilityRole="button" onPress={() => setSession({ status: 'checking' })}
            style={[styles.button, { backgroundColor: colors.accent, paddingHorizontal: 28 }]}>
            <Text style={[styles.buttonText, { color: colors.surface }]}>{t('إعادة المحاولة')}</Text>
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
        <AuthContext.Provider value={{ initialProfile: member ? session.profile : null, signedIn, signedOut }}>
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.canvas } }}>
            <Stack.Protected guard={member} redirectTo="(auth)">
              <Stack.Screen name="(tabs)" />
              <Stack.Screen name="profile" options={detailOptions} />
              <Stack.Screen name="sessions" options={detailOptions} />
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
