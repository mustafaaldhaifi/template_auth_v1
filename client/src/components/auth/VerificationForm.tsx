import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Keyboard, Pressable, Text, TextInput, View } from 'react-native';

import { useAppearance } from '@/hooks/use-appearance';
import type { useRegister } from '@/hooks/use-register';
import { codeLifetimeMinutes, verificationTimes, type Attempt } from '@/services/auth/register';

import { useLanguage } from '@/hooks/use-language';

type Props = ReturnType<typeof useRegister> & { attempt: Attempt };

/**
 * Verify an email or request a replacement code.
 * 1. Read the saved local cooldown and the server's code expiry independently.
 * 2. Return to signup after the grace period unless a request is pending.
 * 3. Show code entry while valid and require both cooldown and challenge for resend.
 */
export function VerificationForm({ attempt, run, loading, reset, verification }: Props) {
  // STEP 1: Recalculate from wall time so refreshing never restarts the wait.
  const { colors } = useAppearance();
  const { styles, t } = useLanguage();
  const [code, setCode] = useState('');
  const [now, setNow] = useState(Date.now);
  const { expiresAt, resendAt, closeAt } = verificationTimes(attempt);
  const expired = now >= expiresAt;
  const remaining = Math.max(0, Math.ceil((resendAt - now) / 1000));
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  // STEP 2: A resend started before closing may still return a fresh deadline.
  useEffect(() => {
    if (now >= closeAt && !loading) void run({ type: 'cancel' });
  }, [now, closeAt, loading, run]);

  // STEP 3: Verification of the email code never waits for Turnstile.
  const resendDisabled = loading || remaining > 0 || !verification.ready;
  const disabled = loading || code.length !== 6;
  if (now >= closeAt && !loading) return null;
  return (
    <>
      <View style={styles.header}>
        <View style={[styles.badge, { backgroundColor: colors.soft }]}>
          <SymbolView name={{ ios: 'envelope', android: 'mail', web: 'mail' }} size={32} tintColor={colors.accent} />
        </View>
        <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>{t('تأكيد البريد الإلكتروني')}</Text>
        <Text style={[styles.subtitle, { color: colors.muted }]}>
          {expired ? t('انتهت صلاحية الرمز المرسل إلى') : t('أدخل الرمز المكوّن من ٦ أرقام المرسل إلى')}
        </Text>
        <Text style={[styles.label, { color: colors.accent }]}>{attempt.identifier}</Text>
      </View>
      {!expired && (
        <>
          <TextInput
            accessibilityLabel={t('رمز التحقق')}
            autoComplete="one-time-code"
            keyboardType="number-pad"
            editable={!loading}
            value={code}
            placeholder="000000"
            placeholderTextColor={colors.muted}
            style={[styles.code, { color: colors.ink, borderColor: colors.border }]}
            onChangeText={text => {
              const digits = text.replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) & 15));
              setCode(digits.replace(/\D/g, '').slice(0, 6));
              reset();
            }}
          />
          <Text style={[styles.subtitle, { color: colors.muted }]}>
            {t('تنتهي صلاحية الرمز خلال {count} دقائق من إرساله', codeLifetimeMinutes)}
          </Text>
          <Pressable accessibilityRole="button" disabled={disabled}
            style={[styles.button, { backgroundColor: colors.accent, opacity: disabled ? 0.55 : 1 }]}
            onPress={() => {
              Keyboard.dismiss();
              void run({ type: 'verify', code });
            }}>
            {loading ? <ActivityIndicator color={colors.surface} /> : (
              <Text style={[styles.buttonText, { color: colors.surface }]}>{t('تأكيد الرمز')}</Text>
            )}
          </Pressable>
        </>
      )}
      {verification.inline}
      <View style={styles.resendRow}>
        {!expired && <Text style={[styles.subtitle, { color: colors.muted }]}>{t('لم يصلك رمز التحقق؟')}</Text>}
        <Pressable accessibilityRole="button" disabled={resendDisabled} hitSlop={8}
          onPress={() => {
            Keyboard.dismiss();
            void run({ type: 'resend' });
          }}>
          <Text style={[styles.resendLink, { color: resendDisabled ? colors.muted : colors.accent }]}>
            {remaining ? t('إعادة الإرسال بعد {count} ثانية', remaining) : t('إعادة إرسال الرمز')}
          </Text>
        </Pressable>
        {expired && loading && <ActivityIndicator color={colors.accent} />}
      </View>
      <Pressable accessibilityRole="button" disabled={loading} onPress={() => void run({ type: 'cancel' })}>
        <Text style={[styles.subtitle, { color: colors.muted }]}>{t('العودة إلى التسجيل')}</Text>
      </Pressable>
    </>
  );
}
