import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import {
  ActivityIndicator, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView,
  Text, TextInput, useWindowDimensions, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAppearance } from '@/hooks/use-appearance';
import { useLanguage } from '@/hooks/use-language';
import { useRecovery } from '@/hooks/use-recovery';

type Recovery = ReturnType<typeof useRecovery>;

function PasswordField({ form, confirm = false }: { form: Recovery; confirm?: boolean }) {
  const { colors } = useAppearance();
  const { styles, t } = useLanguage();
  const [visible, setVisible] = useState(false);
  const label = confirm ? t('تأكيد كلمة المرور') : t('كلمة المرور الجديدة');
  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: colors.ink }]}>{label}</Text>
      <View style={[styles.control, { borderColor: colors.border }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={t(visible ? 'إخفاء' : 'إظهار') + ' ' + label}
          style={styles.toggle} onPress={() => setVisible(!visible)}>
          <SymbolView size={21} tintColor={colors.muted} name={visible
            ? { ios: 'eye.slash', android: 'visibility_off', web: 'visibility_off' }
            : { ios: 'eye', android: 'visibility', web: 'visibility' }} />
        </Pressable>
        <TextInput accessibilityLabel={label} autoComplete="new-password" autoCorrect={false}
          autoCapitalize="none" secureTextEntry={!visible} maxLength={128} editable={!form.busy}
          placeholder={confirm ? t('أعد كتابة كلمة المرور') : t('٨ أحرف على الأقل')} placeholderTextColor={colors.muted}
          style={[styles.input, styles.ltrInput, { color: colors.ink }]} value={confirm ? form.confirmation : form.password}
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
  const { attempt, expired, remaining, busy } = form;
  const disabled = attempt ? !!busy : !form.canSend;
  const sendLabel = remaining ? t('إعادة الإرسال بعد {count} ثانية', remaining) : t('إعادة إرسال الرمز');
  return (
    <>
      <View style={styles.header}>
        <View style={[styles.badge, { backgroundColor: colors.soft }]}>
          <SymbolView name={{ ios: 'lock', android: 'lock', web: 'lock' }} size={32} tintColor={colors.accent} />
        </View>
        <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>
          {attempt ? t('تعيين كلمة مرور جديدة') : t('استعادة كلمة المرور')}
        </Text>
        <Text style={[styles.subtitle, { color: colors.muted }]}>
          {!attempt ? t('أدخل بريدك الإلكتروني لطلب رمز الاستعادة.') : expired
            ? t('انتهت صلاحية الرمز. اطلب رمزًا جديدًا.') : t('إذا كان البريد مسجّلًا، سيصلك رمز من ٦ أرقام صالح لمدة ٥ دقائق.')}
        </Text>
        {attempt && <Text selectable style={[styles.label, { color: colors.accent }]}>{attempt.identifier}</Text>}
      </View>
      {!attempt ? (
        <View style={styles.field}>
          <Text style={[styles.label, { color: colors.ink }]}>{t('البريد الإلكتروني')}</Text>
          <View style={[styles.control, { borderColor: colors.border }]}>
            <TextInput accessibilityLabel={t('البريد الإلكتروني')}
              autoComplete="email" keyboardType="email-address" autoCorrect={false} autoCapitalize="none"
              editable={!busy} value={form.email} maxLength={254} placeholderTextColor={colors.muted}
              style={[styles.input, styles.ltrInput, { color: colors.ink }]} returnKeyType="send"
              onSubmitEditing={() => void form.run('send')}
              onChangeText={text => { form.setEmail(text); form.clearError(); }} />
          </View>
        </View>
      ) : !expired && (
        <>
          <TextInput accessibilityLabel={t('رمز الاستعادة')} autoComplete="one-time-code" keyboardType="number-pad"
            editable={!busy} value={form.code} placeholder="000000" placeholderTextColor={colors.muted}
            style={[styles.code, { color: colors.ink, borderColor: colors.border }]}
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
              {attempt ? t('حفظ كلمة المرور') : remaining ? sendLabel : t('إرسال رمز الاستعادة')}
            </Text>
          )}
        </Pressable>
      )}
      {attempt && (
        <>
          {form.inline}
          <View style={styles.resendRow}>
            {!expired && <Text style={[styles.subtitle, { color: colors.muted }]}>{t('لم يصلك الرمز؟')}</Text>}
            <Pressable accessibilityRole="button" disabled={!form.canSend} hitSlop={6}
              onPress={() => { Keyboard.dismiss(); void form.run('send'); }}>
              <Text style={[styles.resendLink, { color: form.canSend ? colors.accent : colors.muted }]}>
                {busy === 'send' ? t('جارٍ الإرسال…') : sendLabel}
              </Text>
            </Pressable>
          </View>
          <Pressable accessibilityRole="button" disabled={!!busy} onPress={() => void form.run('change')}>
            <Text style={[styles.subtitle, { color: colors.accent }]}>{t('تغيير البريد الإلكتروني')}</Text>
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
                <Text accessibilityLiveRegion="polite" style={[styles.title, { color: colors.ink }]}>{t('تم تغيير كلمة المرور')}</Text>
                {!!form.error && <Text style={[styles.error, { color: colors.error }]}>{t(form.error)}</Text>}
              </View>
            ) : <RecoveryForm form={form} />}
            <Pressable accessibilityRole="link" disabled={!!form.busy} onPress={() => router.dismissTo('/login')}>
              <Text style={[styles.subtitle, { color: colors.accent }]}>{t('العودة إلى تسجيل الدخول')}</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
