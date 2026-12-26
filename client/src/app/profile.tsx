import { useRef, useState } from 'react';
import {
  ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAppearance } from '@/hooks/use-appearance';
import { useLanguage } from '@/hooks/use-language';
import { SettingsHeader } from '@/components/settings-header';
import { useAuth } from '@/hooks/use-auth';
import { logout } from '@/services/auth/logout';
import { useAccountProfile } from '@/hooks/use-account-profile';

export default function ProfileScreen() {
  const { colors } = useAppearance();
  const { styles, t } = useLanguage();
  const { signedOut } = useAuth();
  const { profile, error, setError, retry } = useAccountProfile();
  const [leaving, setLeaving] = useState(false);
  const pending = useRef(false);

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
      signedOut();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذّر تسجيل الخروج.');
    } finally {
      pending.current = false;
      setLeaving(false);
    }
  }

  return (
    <SafeAreaView style={[styles.page, { backgroundColor: colors.canvas }]}>
      <SettingsHeader title={t('الملف الشخصي')} />
      <ScrollView style={styles.page} contentContainerStyle={styles.scroll}>
        <View style={[styles.card, local.card, { backgroundColor: colors.surface }]}>
          {profile ? (
            <View style={local.details}>
              <View style={[local.avatar, { backgroundColor: colors.soft }]}>
                <Text style={[styles.title, { color: colors.accent }]}>
                  {Array.from(profile.first_name)[0]}{Array.from(profile.last_name)[0]}
                </Text>
              </View>
              <Text style={[local.name, { color: colors.ink }]}>{profile.first_name} {profile.last_name}</Text>
              <Text selectable style={[local.email, { color: colors.muted }]}>
                {profile.email || t('لا يوجد بريد إلكتروني')}
              </Text>
            </View>
          ) : !error && <ActivityIndicator accessibilityLabel={t('جارٍ تحميل الملف الشخصي')} color={colors.accent} />}
          {!!error && (
            <Text accessibilityRole="alert" style={[styles.subtitle, { color: colors.error }]}>{t(error)}</Text>
          )}
          {!!(profile || error) && (
            <Pressable accessibilityRole="button" disabled={leaving}
              onPress={profile ? handleLogout : retry}
              style={({ pressed }) => [styles.button, { backgroundColor: colors.accent, opacity: pressed ? 0.8 : 1 }]}>
              <Text style={[styles.buttonText, { color: colors.surface }]}>
                {leaving ? t('جارٍ تسجيل الخروج…') : profile ? t('تسجيل الخروج') : t('إعادة المحاولة')}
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
