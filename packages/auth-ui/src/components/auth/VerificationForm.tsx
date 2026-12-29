import { AuthLogo } from '../../provider';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Keyboard, Pressable, Text, View } from 'react-native';

import { AuthInput } from '../../components/auth/AuthInput';
import { useAppearance } from '../../hooks/use-appearance';
import type { useRegister } from '../../hooks/use-register';
import { codeLifetimeMinutes, verificationTimes, type Attempt } from '../../services/auth';

import { useLanguage } from '../../hooks/use-language';

type Props = ReturnType<typeof useRegister> & { attempt: Attempt };

/**
 * Verify a contact or request a replacement code.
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

  // STEP 3: Verification of the code never waits for Turnstile.
  const resendDisabled = loading || remaining > 0 || !verification.ready;
  const disabled = loading || code.length !== 6;
  if (now >= closeAt && !loading) return null;
  return (
    <>
      <View style={styles.header}>
        <View style={[styles.badge, { backgroundColor: colors.soft }]}>
          <AuthLogo><SymbolView name={{ ios: 'envelope', android: 'mail', web: 'mail' }} size={32} tintColor={colors.accent} /></AuthLogo>
        </View>
        <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>{t(/^\+\d+$/.test(attempt.identifier) ? 'verifyPhone' : 'verifyEmail')}</Text>
        <Text style={[styles.subtitle, { color: colors.muted }]}>
          {expired ? t('expiredCodeSentTo') : t(/^\+\d+$/.test(attempt.identifier) ? 'phoneInstructions' : 'enterCodeSentTo')}
        </Text>
        <Text style={[styles.label, { color: colors.accent }]}>{attempt.identifier}</Text>
      </View>
      {!expired && (
        <>
          <AuthInput
            accessibilityLabel={t('verificationCode')}
            autoComplete="one-time-code"
            keyboardType="number-pad"
            editable={!loading}
            value={code}
            kind="code" placeholder="000000"
            onChangeText={text => {
              const digits = text.replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) & 15));
              setCode(digits.replace(/\D/g, '').slice(0, 6));
              reset();
            }}
          />
          <Text style={[styles.subtitle, { color: colors.muted }]}>
            {t('codeExpiresInMinutes', codeLifetimeMinutes)}
          </Text>
          <Pressable accessibilityRole="button" disabled={disabled}
            style={[styles.button, { backgroundColor: colors.accent, opacity: disabled ? 0.55 : 1 }]}
            onPress={() => {
              Keyboard.dismiss();
              void run({ type: 'verify', code });
            }}>
            {loading ? <ActivityIndicator color={colors.surface} /> : (
              <Text style={[styles.buttonText, { color: colors.surface }]}>{t('verifyCode')}</Text>
            )}
          </Pressable>
        </>
      )}
      {verification.inline}
      <View style={styles.resendRow}>
        {!expired && <Text style={[styles.subtitle, { color: colors.muted }]}>{t('missingVerificationCode')}</Text>}
        <Pressable accessibilityRole="button" disabled={resendDisabled} hitSlop={8}
          onPress={() => {
            Keyboard.dismiss();
            void run({ type: 'resend' });
          }}>
          <Text style={[styles.resendLink, { color: resendDisabled ? colors.muted : colors.accent }]}>
            {remaining ? t('resendInSeconds', remaining) : t('resendCode')}
          </Text>
        </Pressable>
        {expired && loading && <ActivityIndicator color={colors.accent} />}
      </View>
      <Pressable accessibilityRole="button" disabled={loading} onPress={() => void run({ type: 'cancel' })}>
        <Text style={[styles.subtitle, { color: colors.muted }]}>{t('backToSignUp')}</Text>
      </Pressable>
    </>
  );
}
