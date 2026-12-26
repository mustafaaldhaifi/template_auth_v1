import { router, useFocusEffect } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, useColorScheme, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { dark, light, styles } from '@/components/auth/registration-styles';
import { useAuth } from '@/hooks/use-auth';
import { SessionEnded } from '@/services/auth/session';
import { manageSessions, type AccountSession, type SessionAction } from '@/services/auth/sessions';

const platforms = { 1: 'Android', 2: 'iOS', 3: 'متصفح الويب' };

function deviceLabel(row: AccountSession) {
  const platform = platforms[row.platform_id];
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
  const colors = useColorScheme() === 'dark' ? dark : light;
  const [rows, setRows] = useState<AccountSession[]>([]);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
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
      if (action.action !== 'list') setNotice('تم تحديث الجلسات بنجاح.');
    } catch (cause) {
      if (pending.current !== action) return;
      if (cause instanceof SessionEnded) signedOut();
      else setError(cause instanceof Error ? cause.message : 'تعذّر تحديث الجلسات.');
    } finally {
      // STEP 3: Ignore completion after blur or a new request.
      if (pending.current === action) {
        pending.current = null;
        setBusy(false);
      }
    }
  }, [signedOut]);

  // STEP 1: Do not retain account details across visits.
  useFocusEffect(useCallback(() => {
    void run({ action: 'list' });
    return () => {
      pending.current = null;
      setRows([]);
      setConfirm(null);
    };
  }, [run]));

  // STEP 2: Keep the confirmation in context on both web and native.
  function revokeControl(target: string) {
    const all = target === 'others';
    const label = all ? 'إنهاء جميع الجلسات الأخرى' : 'إنهاء الجلسة';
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
          {all ? 'تسجيل الخروج من كل الأجهزة الأخرى؟' : 'تسجيل الخروج من هذا الجهاز؟'}
        </Text>
        <View style={styles.names}>
          <Pressable accessibilityRole="button" style={[local.choice, { backgroundColor: colors.error }]}
            onPress={() => run(all ? { action: 'revoke_others' } : { action: 'revoke', session_id: target })}>
            <Text style={[local.bold, { color: colors.surface }]}>تأكيد الإنهاء</Text>
          </Pressable>
          <Pressable accessibilityRole="button" style={[local.choice, { backgroundColor: colors.soft }]}
            onPress={() => setConfirm(null)}>
            <Text style={[local.bold, { color: colors.accent }]}>إلغاء</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  // STEP 3: Only other devices expose revocation controls.
  return (
    <SafeAreaView style={[styles.page, { backgroundColor: colors.canvas }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={[styles.card, local.card, { backgroundColor: colors.surface }]}>
          <Pressable accessibilityRole="link" style={local.back} onPress={() => router.dismissTo('./')}>
            <Text style={[local.bold, { color: colors.accent }]}>العودة إلى الملف الشخصي</Text>
          </Pressable>
          <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>إدارة الجلسات</Text>
          {busy && <ActivityIndicator accessibilityLabel="جارٍ تحديث الجلسات" color={colors.accent} />}
          {!!error && (
            <View>
              <Text accessibilityRole="alert" style={[styles.subtitle, { color: colors.error }]}>{error}</Text>
              <Pressable accessibilityRole="button" style={local.action} onPress={() => run({ action: 'list' })}>
                <Text style={[local.bold, { color: colors.accent }]}>إعادة تحميل الجلسات</Text>
              </Pressable>
            </View>
          )}
          {!!notice && <Text accessibilityLiveRegion="polite" style={[styles.subtitle, { color: colors.accent }]}>{notice}</Text>}
          {rows.map(row => (
            <View key={row.id} style={[local.device, { borderColor: row.is_current ? colors.accent : colors.border }]}>
              <View style={local.row}>
                <View style={[local.icon, { backgroundColor: colors.soft }]}>
                  <SymbolView size={24} tintColor={colors.accent} name={row.platform_id === 3
                    ? { ios: 'globe', android: 'language', web: 'language' }
                    : { ios: 'iphone', android: 'smartphone', web: 'smartphone' }} />
                </View>
                <View style={local.info}>
                  {row.is_current && <Text style={[styles.label, { color: colors.accent }]}>الجلسة الحالية</Text>}
                  <Text style={[styles.label, { color: colors.ink }]}>{deviceLabel(row)}</Text>
                  {!!row.os_version && <Text style={[local.detail, { color: colors.muted }]}>{row.os_version}</Text>}
                </View>
              </View>
              <Text style={[local.detail, { color: colors.muted }]}>
                تسجيل الدخول في {new Date(row.created_at).toLocaleString('ar', {
                  day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit',
                })}
              </Text>
              {!row.is_current && revokeControl(row.id)}
            </View>
          ))}
          {rows.length > 1 && revokeControl('others')}
          {rows.length === 1 && <Text style={[styles.subtitle, { color: colors.muted }]}>لا توجد جلسات أخرى نشطة.</Text>}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const local = StyleSheet.create({
  card: { padding: 20, gap: 16 },
  back: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-end' },
  device: { borderWidth: 1, borderRadius: 18, padding: 14, gap: 10 },
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12 },
  icon: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  info: { flex: 1, gap: 4 },
  detail: { fontSize: 14, lineHeight: 21, textAlign: 'right' },
  action: { borderRadius: 12, minHeight: 46, alignItems: 'center', justifyContent: 'center' },
  bold: { fontSize: 15, fontWeight: '700', textAlign: 'center' },
  prompt: { gap: 10 },
  choice: { flex: 1, minHeight: 46, borderRadius: 12, justifyContent: 'center' },
});
