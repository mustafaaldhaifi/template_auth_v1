import { VersionFooter } from '../version';
import { AuthLogo } from '../provider';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import {
  ActivityIndicator, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView,
  Text, useWindowDimensions, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ContactField } from '../components/auth/ContactField';
import { AuthInput } from '../components/auth/AuthInput';
import { useAppearance } from '../hooks/use-appearance';
import { useLanguage } from '../hooks/use-language';
import { useRecovery } from '../hooks/use-recovery';

type Recovery = ReturnType<typeof useRecovery>;

function PasswordField({ form, confirm = false }: { form: Recovery; confirm?: boolean }) {
  const { colors } = useAppearance();
  const { styles, t } = useLanguage();
  const [visible, setVisible] = useState(false);
  const label = confirm ? t('confirmPassword') : t('newPassword');
  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: colors.ink }]}>{label}</Text>
      <View style={[styles.control, { borderColor: colors.border }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={t(visible ? 'hide' : 'show') + ' ' + label}
          style={styles.toggle} onPress={() => setVisible(!visible)}>
          <SymbolView size={21} tintColor={colors.muted} name={visible
            ? { ios: 'eye.slash', android: 'visibility_off', web: 'visibility_off' }
            : { ios: 'eye', android: 'visibility', web: 'visibility' }} />
        </Pressable>
        <AuthInput accessibilityLabel={label} autoComplete="new-password" autoCorrect={false}
          autoCapitalize="none" secureTextEntry={!visible} maxLength={128} editable={!form.busy}
          placeholder={confirm ? t('confirmPasswordPlaceholder') : t('passwordLengthHint')}
          value={confirm ? form.confirmation : form.password}
          onChangeText={text => {
            if (confirm) form.setConfirmation(text);
            else form.setPassword(text);
            form.clearError();
          }} />
      </View>
    </View>
  );
}

function RecoveryForm({ form }: { form: Recovery }) {
  const { colors } = useAppearance();
  const { styles, t } = useLanguage();
  const { byPhone, attempt, expired, remaining, busy } = form;
  const disabled = attempt ? !!busy : !form.canSend;
  const sendLabel = remaining ? t('resendInSeconds', remaining) : t('resendCode');
  return (
    <>
      <View style={styles.header}>
        <View style={[styles.badge, { backgroundColor: colors.soft }]}>
          <AuthLogo><SymbolView name={{ ios: 'lock', android: 'lock', web: 'lock' }} size={32} tintColor={colors.accent} /></AuthLogo>
        </View>
        <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>
          {attempt ? t('setNewPassword') : t('resetPassword')}
        </Text>
        <Text style={[styles.subtitle, { color: colors.muted }]}>
          {!attempt ? t(byPhone ? 'resetPhonePrompt' : 'resetEmailPrompt') : expired
            ? t('expiredCodeRequestNew') : t(byPhone ? 'phoneResetInstructions' : 'resetCodeInstructions')}
        </Text>
        {attempt && <Text selectable style={[styles.label, { color: colors.accent }]}>{attempt.identifier}</Text>}
      </View>
      {!attempt ? (
        <ContactField draft={form.draft} clearError={form.clearError} purpose="recovery" byPhone={byPhone} disabled={!!busy}
          onToggle={() => { form.setByPhone(!byPhone); form.clearError(); }}>
          <View style={[styles.control, { borderColor: colors.border }]}>
            <AuthInput accessibilityLabel={t('email')} placeholder={t('emailPlaceholder')}
              autoComplete="email" keyboardType="email-address" autoCorrect={false} autoCapitalize="none"
              editable={!busy} value={form.email} maxLength={254}
              returnKeyType="send"
              onSubmitEditing={() => void form.run('send')}
              onChangeText={text => { form.setEmail(text); form.clearError(); }} />
          </View>
        </ContactField>
      ) : !expired && (
        <>
          <AuthInput accessibilityLabel={t('resetCode')} autoComplete="one-time-code" keyboardType="number-pad"
            editable={!busy} value={form.code} kind="code" placeholder="000000"
            onChangeText={text => {
              const digits = text.replace(/[٠-٩۰-۹]/g, n => String(n.charCodeAt(0) & 15));
              form.setCode(digits.replace(/\D/g, '').slice(0, 6));
              form.clearError();
            }} />
          <PasswordField form={form} />
          <PasswordField form={form} confirm />
        </>
      )}
      {!attempt && form.inline}
      {!!form.error && <Text accessibilityRole="alert" style={[styles.error, { color: colors.error }]}>{t(form.error)}</Text>}
      {!!form.notice && <Text accessibilityLiveRegion="polite" style={[styles.subtitle, { color: colors.accent }]}>{t(form.notice)}</Text>}
      {!expired && (
        <Pressable accessibilityRole="button" disabled={disabled}
          onPress={() => { Keyboard.dismiss(); void form.run(attempt ? 'reset' : 'send'); }}
          style={({ pressed }) => [styles.button, { marginTop: 0, backgroundColor: colors.accent, opacity: disabled ? 0.55 : pressed ? 0.8 : 1 }]}>
          {busy === (attempt ? 'reset' : 'send') ? <ActivityIndicator color={colors.surface} /> : (
            <Text style={[styles.buttonText, { color: colors.surface }]}>
              {attempt ? t('savePassword') : remaining ? sendLabel : t('sendResetCode')}
            </Text>
          )}
        </Pressable>
      )}
      {attempt && (
        <>
          {form.inline}
          <View style={styles.resendRow}>
            {!expired && <Text style={[styles.subtitle, { color: colors.muted }]}>{t('missingResetCode')}</Text>}
            <Pressable accessibilityRole="button" disabled={!form.canSend} hitSlop={6}
              onPress={() => { Keyboard.dismiss(); void form.run('send'); }}>
              <Text style={[styles.resendLink, { color: form.canSend ? colors.accent : colors.muted }]}>
                {busy === 'send' ? t('sending') : sendLabel}
              </Text>
            </Pressable>
          </View>
          <Pressable accessibilityRole="button" disabled={!!busy} onPress={() => void form.run('change')}>
            <Text style={[styles.subtitle, { color: colors.accent }]}>{t(byPhone ? 'changePhone' : 'changeEmail')}</Text>
          </Pressable>
        </>
      )}
    </>
  );
}

export default function ForgotPasswordScreen() {
  const { colors } = useAppearance();
  const { styles, t } = useLanguage();
  const { width } = useWindowDimensions();
  const form = useRecovery();
  return (
    <SafeAreaView style={[styles.page, { backgroundColor: colors.canvas }]}>
      <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={[styles.card, { backgroundColor: colors.surface, padding: width < 480 ? 20 : 34 }]}>
            {!form.ready ? <ActivityIndicator color={colors.accent} /> : form.complete ? (
              <View style={styles.header}>
                <SymbolView name={{ ios: 'checkmark.circle', android: 'check_circle', web: 'check_circle' }}
                  size={52} tintColor={colors.accent} />
                <Text accessibilityLiveRegion="polite" style={[styles.title, { color: colors.ink }]}>{t('passwordChanged')}</Text>
                {!!form.error && <Text style={[styles.error, { color: colors.error }]}>{t(form.error)}</Text>}
              </View>
            ) : <RecoveryForm form={form} />}
            <Pressable accessibilityRole="link" disabled={!!form.busy} onPress={() => router.dismissTo('/login')}>
              <Text style={[styles.subtitle, { color: colors.accent }]}>{t('backToSignIn')}</Text>
            </Pressable>
          </View>
          <VersionFooter />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
