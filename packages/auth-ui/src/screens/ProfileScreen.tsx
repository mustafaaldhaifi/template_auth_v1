import { VersionFooter } from '../version';
import { UsernameField } from '../components/auth/UsernameField';
import { useAuthFeatures } from '../provider';
import { SymbolView } from 'expo-symbols';
import { useRef, useState } from 'react';
import {
  ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAppearance } from '../hooks/use-appearance';
import { errorKey, useLanguage } from '../hooks/use-language';
import { DeleteAccountDialog } from '../components/auth/AccountDialogs';
import { SettingsHeader } from '../components/settings-header';
import { ProfileActionDialog, type ProfileAction } from '../components/profile-action-dialog';
import { useAuth } from '../hooks/use-auth';
import { logout, type Profile } from '../services/auth';
import { useAccountProfile } from '../hooks/use-account-profile';

/**
 * Present contacts and offer additions for the signed-in account.
 * 1. Distinguish missing contacts and inactive methods from unavailable data.
 * 2. Show enabled methods and offer additions only for confirmed missing values.
 */
function AccountDetails({ profile, open }: { profile: Profile; open: (action: ProfileAction) => void }) {
  const { AUTH_FEATURES, passwordEnabled, recoveryEnabled } = useAuthFeatures();
  // STEP 1: Provider membership is independent of the current sign-in method.
  const { colors } = useAppearance();
  const { styles, t } = useLanguage();
  const google = profile.providers?.includes('google');
  const contacts = [
    { label: 'email', value: profile.email, icon: { ios: 'envelope', android: 'mail', web: 'mail' } },
    { label: 'phoneNumber', value: profile.phone, icon: { ios: 'phone', android: 'call', web: 'call' } },
  ] as const;
  const methods = [
    { label: 'password', active: profile.has_password, status: profile.has_password ? 'passwordEnabled' : 'passwordDisabled',
      action: recoveryEnabled && AUTH_FEATURES.emailLogin && profile.has_password === false && profile.email ? 'password' : null },
    { label: 'googleAccount', active: google, status: google ? 'linked' : 'notLinked',
      action: google === false ? 'google' : null },
  ] as const;

  // STEP 2: Missing response fields from older servers must never enable additions.
  const actionButton = (action: ProfileAction) => (
    <Pressable accessibilityRole="button" accessibilityLabel={t(action === 'phone' ? 'addPhone'
      : action === 'google' ? 'googleLinkTitle' : 'addPassword')} hitSlop={5} onPress={() => open(action)}
      style={({ pressed }) => [local.action, { backgroundColor: colors.soft, opacity: pressed ? 0.7 : 1 }]}>
      <Text style={[styles.label, { color: colors.accent }]}>{t(action === 'google' ? 'profileLink' : 'profileAdd')}</Text>
    </Pressable>
  );
  return (
    <>
      <View style={local.section}>
        <Text accessibilityRole="header" style={[styles.label, { color: colors.muted }]}>{t('accountDetails')}</Text>
        <View style={[local.group, { borderColor: colors.border }]}>
          {contacts.filter(item => item.label !== 'phoneNumber' || AUTH_FEATURES.phoneLogin || item.value).map(({ label, value, icon }, index) => (
            <View key={label} style={[local.row, styles.row, { borderColor: colors.border }, index > 0 && local.divider]}>
              <View style={[local.icon, { backgroundColor: colors.soft }]}>
                <SymbolView name={icon} size={21} tintColor={colors.accent} />
              </View>
              <View style={local.contact}>
                <Text style={[styles.align, local.caption, { color: colors.muted }]}>{t(label)}</Text>
                <Text selectable={!!value} style={[local.value, !!value && local.ltr,
                  styles.align, { color: value ? colors.ink : colors.muted }]}>
                  {value === undefined ? t('unavailable') : value || t('notAdded')}
                </Text>
              </View>
              {AUTH_FEATURES.phoneLogin && label === 'phoneNumber' && value === null && actionButton('phone')}
            </View>
          ))}
        </View>
      </View>
      {(passwordEnabled || AUTH_FEATURES.googleLogin) && (
        <View style={local.section}>
          <Text accessibilityRole="header" style={[styles.label, { color: colors.muted }]}>{t('signInMethods')}</Text>
          <View style={[local.group, { borderColor: colors.border }]}>
            {methods.filter(item => item.label === 'password' ? passwordEnabled : AUTH_FEATURES.googleLogin).map(({ label, active, status, action }, index) => (
              <View key={label} style={[local.row, styles.row, local.method, { borderColor: colors.border }, index > 0 && local.divider]}>
                <View style={[styles.row, local.methodLabel]}>
                  <View style={[local.icon, { backgroundColor: colors.soft }]}>
                    {label === 'password' ? (
                      <SymbolView name={{ ios: 'key', android: 'key', web: 'key' }} size={21} tintColor={colors.accent} />
                    ) : (
                      <Image source={require('../../assets/images/google-g.png')} style={local.google} accessible={false} />
                    )}
                  </View>
                  <View style={{ flexShrink: 1 }}>
                    <Text style={[styles.label, { color: colors.ink }]}>{t(label)}</Text>
                    {action && <Text style={[local.caption, styles.align, { color: colors.muted }]}>{t(status)}</Text>}
                  </View>
                </View>
                {action ? actionButton(action) : <View style={[local.badge, { backgroundColor: active ? colors.soft : colors.canvas }]}>
                  <View style={[local.dot, { backgroundColor: active ? colors.accent : colors.muted }]} />
                  <Text style={[local.status, { color: active ? colors.accent : colors.muted }]}>
                    {active === undefined ? t('unavailable') : t(status)}
                  </Text>
                </View>}
                {label === 'googleAccount' && active && (
                  <Text selectable={!!profile.google_email} style={[local.providerEmail, styles.align,
                    !!profile.google_email && local.ltr, { color: colors.muted }]}>
                    {profile.google_email || t(profile.google_email === null ? 'googleEmailPending' : 'unavailable')}
                  </Text>
                )}
              </View>
            ))}
          </View>
        </View>
      )}
    </>
  );
}

export default function ProfileScreen() {
  const { AUTH_FEATURES } = useAuthFeatures();
  const { colors } = useAppearance();
  const { styles, t } = useLanguage();
  const { signedOut } = useAuth();
  const { profile, error, setError, retry } = useAccountProfile();
  const [leaving, setLeaving] = useState(false);
  const [action, setAction] = useState<ProfileAction>();
  const [deleting, setDeleting] = useState(false);
  const [saved, setSaved] = useState(false);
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
      setError(errorKey(cause, 'signOutFailed'));
    } finally {
      pending.current = false;
      setLeaving(false);
    }
  }

  return (
    <SafeAreaView style={[styles.page, { backgroundColor: colors.canvas }]}>
      <SettingsHeader title={t('profile')} />
      <ScrollView style={styles.page} contentContainerStyle={styles.scroll}>
        <View style={[styles.card, local.card, { backgroundColor: colors.surface }]}>
          {profile ? (
            <>
              <View style={local.details}>
                <View style={[local.avatar, { backgroundColor: colors.soft }]}>
                  <Text style={[styles.title, { color: colors.accent }]}>
                    {Array.from(profile.first_name)[0]}{Array.from(profile.last_name)[0]}
                  </Text>
                </View>
                <Text style={[local.name, { color: colors.ink }]}>{profile.first_name} {profile.last_name}</Text>
              </View>
              {AUTH_FEATURES.usernameLogin && profile.username !== undefined && (
                <UsernameField profile={profile} onSaved={() => { setSaved(true); retry(); }} />
              )}
              <AccountDetails profile={profile} open={next => { setSaved(false); setAction(next); }} />
              {saved && <Text accessibilityLiveRegion="polite" style={[styles.subtitle, { color: colors.accent }]}>
                {t('profileSaved')}
              </Text>}
              {action && <ProfileActionDialog action={action} email={profile.email} hasPassword={!!profile.has_password}
                onClose={() => setAction(undefined)}
                onSaved={() => { setAction(undefined); setSaved(true); retry(); }} />}
            </>
          ) : !error && <ActivityIndicator accessibilityLabel={t('loadingProfile')} color={colors.accent} />}
          {!!error && (
            <Text accessibilityRole="alert" style={[styles.subtitle, { color: colors.error }]}>{t(error)}</Text>
          )}
          {!!(profile || error) && (
            <Pressable accessibilityRole="button" disabled={leaving}
              onPress={profile ? handleLogout : retry}
              style={({ pressed }) => [styles.button, { backgroundColor: colors.accent, opacity: pressed ? 0.8 : 1 }]}>
              <Text style={[styles.buttonText, { color: colors.surface }]}>
                {leaving ? t('signingOut') : profile ? t('signOut') : t('retry')}
              </Text>
            </Pressable>
          )}
          {AUTH_FEATURES.accountDeletion && profile && (profile.has_password || (AUTH_FEATURES.googleLogin && profile.has_password === false && profile.providers?.includes('google'))) && (
            <Pressable accessibilityRole="button" disabled={leaving}
              onPress={() => { setSaved(false); setError(''); setDeleting(true); }}
              style={({ pressed }) => [styles.button, styles.row, {
                borderWidth: 1, borderColor: colors.error, gap: 8, opacity: leaving ? 0.5 : pressed ? 0.75 : 1,
              }]}>
              <SymbolView name={{ ios: 'trash', android: 'delete', web: 'delete' }} size={20} tintColor={colors.error} />
              <Text style={[styles.buttonText, { color: colors.error }]}>{t('deleteAccount')}</Text>
            </Pressable>
          )}
          {profile && deleting && <DeleteAccountDialog profile={profile} close={() => setDeleting(false)} />}
        </View>
        <VersionFooter />
      </ScrollView>
    </SafeAreaView>
  );
}

const local = StyleSheet.create({
  card: { paddingHorizontal: 18, paddingVertical: 24, gap: 20 },
  details: { alignItems: 'center', gap: 6 },
  avatar: { width: 84, height: 84, borderRadius: 42, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  name: { fontSize: 22, fontWeight: '700', textAlign: 'center' },
  section: { gap: 9 },
  group: { borderWidth: 1, borderRadius: 16, overflow: 'hidden' },
  row: { alignItems: 'center', gap: 10, padding: 13 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth },
  icon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  google: { width: 21, height: 21 },
  action: { paddingHorizontal: 14, minHeight: 38, borderRadius: 12, justifyContent: 'center' },
  providerEmail: { width: '100%', fontSize: 15 },
  contact: { flex: 1, minWidth: 0, gap: 3 },
  caption: { fontSize: 13, fontWeight: '500' },
  value: { fontSize: 16 },
  ltr: { writingDirection: 'ltr' },
  method: { flexWrap: 'wrap', justifyContent: 'space-between' },
  methodLabel: { alignItems: 'center', gap: 10, maxWidth: '100%' },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 16, paddingHorizontal: 10, paddingVertical: 5 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  status: { fontSize: 13, fontWeight: '600' },
});
