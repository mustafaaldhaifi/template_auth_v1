import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, useColorScheme, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { dark, light, styles } from '@/components/auth/registration-styles';
import { useAuth } from '@/hooks/use-auth';
import { logout } from '@/services/auth/logout';
import { getProfile, type Profile } from '@/services/auth/profile';
import { SessionEnded } from '@/services/auth/session';

/**
 * Show the current account whenever Home receives focus.
 * 1. Reuse the startup profile once, then refresh on subsequent visits.
 * 2. Redirect ended sessions and offer retries for temporary failures.
 * 3. Render account details, session management and logout only after authentication.
 */
export default function HomeScreen() {
  const colors = useColorScheme() === 'dark' ? dark : light;
  const { initialProfile, signedOut } = useAuth();
  const firstVisit = useRef(!!initialProfile);
  const [profile, setProfile] = useState<Profile | null>(initialProfile);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const pending = useRef(false);

  // STEP 1: Skip a duplicate fetch only when startup already verified this account.
  useFocusEffect(useCallback(() => {
    if (firstVisit.current) {
      firstVisit.current = false;
      return () => setProfile(null);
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
      else setError(cause instanceof Error ? cause.message : 'تعذّر تحميل الملف الشخصي.');
    });
    return () => {
      active = false;
      setProfile(null);
    };
  }, [retry, signedOut]));

  /**
   * End the displayed session.
   * 1. Ignore repeated taps.
   * 2. Clear the profile on success or keep it available for retry.
   */
  async function handleLogout() {
    // STEP 1: Lock before React updates the button.
    if (pending.current) return;
    pending.current = true;
    setLeaving(true);
    setError('');

    // STEP 2: Navigate only after revocation succeeds.
    try {
      await logout();
      setProfile(null);
      signedOut();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذّر تسجيل الخروج.');
    } finally {
      pending.current = false;
      setLeaving(false);
    }
  }

  // STEP 3: Never show placeholder account data while the session is being checked.
  return (
    <SafeAreaView style={[styles.page, { backgroundColor: colors.canvas }]} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={[styles.scroll, styles.tabInsets]}>
        <View style={[styles.card, local.card, { backgroundColor: colors.surface }]}>
          <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>الملف الشخصي</Text>
          {profile ? (
            <View style={local.details}>
              <View style={[local.avatar, { backgroundColor: colors.soft }]}>
                <Text style={[styles.title, { color: colors.accent }]}>
                  {Array.from(profile.first_name)[0]}{Array.from(profile.last_name)[0]}
                </Text>
              </View>
              <Text style={[local.name, { color: colors.ink }]}>{profile.first_name} {profile.last_name}</Text>
              <Text selectable style={[local.email, { color: colors.muted }]}>
                {profile.email || 'لا يوجد بريد إلكتروني'}
              </Text>
            </View>
          ) : !error && <ActivityIndicator accessibilityLabel="جارٍ تحميل الملف الشخصي" color={colors.accent} />}
          {!!error && (
            <Text accessibilityRole="alert" style={[styles.subtitle, { color: colors.error }]}>{error}</Text>
          )}
          {profile && (
            <Pressable accessibilityRole="link" disabled={leaving} onPress={() => router.push('/sessions')}
              style={({ pressed }) => [styles.button, { backgroundColor: colors.soft, opacity: pressed ? 0.8 : 1 }]}>
              <Text style={[styles.buttonText, { color: colors.accent }]}>إدارة الجلسات</Text>
            </Pressable>
          )}
          {!!(profile || error) && (
            <Pressable accessibilityRole="button" disabled={leaving}
              onPress={profile ? handleLogout : () => setRetry(value => value + 1)}
              style={({ pressed }) => [styles.button, { backgroundColor: colors.accent, opacity: pressed ? 0.8 : 1 }]}>
              <Text style={[styles.buttonText, { color: colors.surface }]}>
                {leaving ? 'جارٍ تسجيل الخروج…' : profile ? 'تسجيل الخروج' : 'إعادة المحاولة'}
              </Text>
            </Pressable>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const local = StyleSheet.create({
  card: { paddingHorizontal: 24, paddingVertical: 32, gap: 24 },
  details: { alignItems: 'center', gap: 6 },
  avatar: { width: 84, height: 84, borderRadius: 42, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  name: { fontSize: 22, fontWeight: '700', textAlign: 'center' },
  email: { fontSize: 16, textAlign: 'center', writingDirection: 'ltr' },
});
