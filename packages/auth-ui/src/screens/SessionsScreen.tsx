import { VersionFooter } from '../version';
import { useFocusEffect } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { TranslationKey } from '../constants/en';
import { useAppearance } from '../hooks/use-appearance';
import { errorKey, useLanguage } from '../hooks/use-language';
import { SettingsHeader } from '../components/settings-header';
import { useAuth } from '../hooks/use-auth';
import { SessionEnded, manageSessions, type AccountSession, type SessionAction } from '../services/auth';

const platforms = { 1: 'android', 2: 'ios', 3: 'webBrowser' } as const;

function deviceLabel(row: AccountSession, platform: string) {
  const name = row.device_name?.trim();
  return name && name !== 'Web' && name !== platform ? platform + ' · ' + name : platform;
}

/**
 * Manage the signed-in user's other sessions.
 * 1. Load on focus and discard replies after navigating away.
 * 2. Ask for confirmation beside the selected device or bulk action.
 * 3. Show the current device separately from revocable sessions.
 */
export default function SessionsScreen() {
  const { signedOut } = useAuth();
  const { colors } = useAppearance();
  const { styles, t, language } = useLanguage();
  const [rows, setRows] = useState<AccountSession[]>([]);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<TranslationKey | ''>('');
  const [notice, setNotice] = useState<TranslationKey | ''>('');
  const pending = useRef<SessionAction | null>(null);

  /**
   * Synchronize the list with the server.
   * 1. Serialize actions and reset feedback.
   * 2. Apply only the latest response and redirect expired sessions.
   * 3. Release the lock only for the matching request.
   */
  const run = useCallback(async (action: SessionAction) => {
    // STEP 1: Prevent duplicate confirmations before the next render.
    if (pending.current) return;
    pending.current = action;
    setBusy(true);
    setConfirm(null);
    setError('');
    setNotice('');
    try {
      // STEP 2: The server returns the refreshed list after each action.
      const result = await manageSessions(action);
      if (pending.current !== action) return;
      setRows(result);
      if (action.action !== 'list') setNotice('sessionsUpdated');
    } catch (cause) {
      if (pending.current !== action) return;
      if (cause instanceof SessionEnded) signedOut();
      else setError(errorKey(cause, 'sessionsUpdateFailed'));
    } finally {
      // STEP 3: Ignore completion after blur or a new request.
      if (pending.current === action) {
        pending.current = null;
        setBusy(false);
      }
    }
  }, [signedOut]);

  // STEP 1: Reset on entry so the list stays visible during the exit transition.
  useFocusEffect(useCallback(() => {
    setRows([]);
    void run({ action: 'list' });
    return () => {
      pending.current = null;
    };
  }, [run]));

  // STEP 2: Keep the confirmation in context on both web and native.
  function revokeControl(target: string) {
    const all = target === 'others';
    const label = all ? t('endOtherSessions') : t('endSession');
    if (confirm !== target) {
      return (
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => setConfirm(target)}
          style={[local.action, all && { borderColor: colors.error, borderWidth: 1 }]}>
          <Text style={[local.bold, { color: colors.error }]}>{label}</Text>
        </Pressable>
      );
    }
    return (
      <View style={local.prompt}>
        <Text style={[styles.subtitle, { color: colors.ink }]}>
          {all ? t('confirmEndOtherSessions') : t('confirmEndSession')}
        </Text>
        <View style={styles.names}>
          <Pressable accessibilityRole="button" style={[local.choice, { backgroundColor: colors.error }]}
            onPress={() => run(all ? { action: 'revoke_others' } : { action: 'revoke', session_id: target })}>
            <Text style={[local.bold, { color: colors.surface }]}>{t('confirm')}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" style={[local.choice, { backgroundColor: colors.soft }]}
            onPress={() => setConfirm(null)}>
            <Text style={[local.bold, { color: colors.accent }]}>{t('cancel')}</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  // STEP 3: Only other devices expose revocation controls.
  return (
    <SafeAreaView style={[styles.page, { backgroundColor: colors.canvas }]}>
      <SettingsHeader title={t('manageSessions')} />
      <ScrollView style={styles.page} contentContainerStyle={styles.scroll}>
        <View style={[styles.card, local.card, { backgroundColor: colors.surface }]}>
          {busy && <ActivityIndicator accessibilityLabel={t('updatingSessions')} color={colors.accent} />}
          {!!error && (
            <View>
              <Text accessibilityRole="alert" style={[styles.subtitle, { color: colors.error }]}>{t(error)}</Text>
              <Pressable accessibilityRole="button" style={local.action} onPress={() => run({ action: 'list' })}>
                <Text style={[local.bold, { color: colors.accent }]}>{t('reloadSessions')}</Text>
              </Pressable>
            </View>
          )}
          {!!notice && <Text accessibilityLiveRegion="polite" style={[styles.subtitle, { color: colors.accent }]}>{t(notice)}</Text>}
          {rows.map(row => (
            <View key={row.id} style={[local.device, { borderColor: row.is_current ? colors.accent : colors.border }]}>
              <View style={[local.row, styles.row]}>
                <View style={[local.icon, { backgroundColor: colors.soft }]}>
                  <SymbolView size={24} tintColor={colors.accent} name={row.platform_id === 3
                    ? { ios: 'globe', android: 'language', web: 'language' }
                    : { ios: 'iphone', android: 'smartphone', web: 'smartphone' }} />
                </View>
                <View style={local.info}>
                  {row.is_current && <Text style={[styles.label, { color: colors.accent }]}>{t('currentSession')}</Text>}
                  <Text style={[styles.label, { color: colors.ink }]}>{deviceLabel(row, t(platforms[row.platform_id]))}</Text>
                  {!!row.os_version && <Text style={[local.detail, styles.align, { color: colors.muted }]}>{row.os_version}</Text>}
                </View>
              </View>
              <Text style={[local.detail, styles.align, { color: colors.muted }]}>
                {t('signedInOn')} {new Date(row.created_at).toLocaleString(language, {
                  day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit',
                })}
              </Text>
              {!row.is_current && revokeControl(row.id)}
            </View>
          ))}
          {rows.length > 1 && revokeControl('others')}
          {rows.length === 1 && <Text style={[styles.subtitle, { color: colors.muted }]}>{t('noOtherSessions')}</Text>}
        </View>
        <VersionFooter />
      </ScrollView>
    </SafeAreaView>
  );
}

const local = StyleSheet.create({
  card: { padding: 20, gap: 16 },
  device: { borderWidth: 1, borderRadius: 18, padding: 14, gap: 10 },
  row: { alignItems: 'center', gap: 12 },
  icon: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  info: { flex: 1, gap: 4 },
  detail: { fontSize: 14, lineHeight: 21 },
  action: { borderRadius: 12, minHeight: 46, alignItems: 'center', justifyContent: 'center' },
  bold: { fontSize: 15, fontWeight: '700', textAlign: 'center' },
  prompt: { gap: 10 },
  choice: { flex: 1, minHeight: 46, borderRadius: 12, justifyContent: 'center' },
});
