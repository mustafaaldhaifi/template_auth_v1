import { Link, router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView,
  Text, TextInput, useWindowDimensions, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAppearance } from '@/hooks/use-appearance';
import { useLanguage } from '@/hooks/use-language';
import { VerificationForm } from '@/components/auth/VerificationForm';
import { useRegister } from '@/hooks/use-register';

const initial = { first: '', last: '', email: '', password: '', confirmation: '' };
type Field = keyof typeof initial;
const labels = {
  first: 'الاسم الأول', last: 'اسم العائلة', email: 'البريد الإلكتروني',
  password: 'كلمة المرور', confirmation: 'تأكيد كلمة المرور',
};
const hints = {
  first: 'مثال محمد', last: 'مثال أحمد', email: 'name@example.com',
  password: '٨ أحرف على الأقل', confirmation: 'أعد كتابة كلمة المرور',
};

/**
 * Validate the draft locally without changing the password.
 * 1. Reject empty fields and malformed email addresses.
 * 2. Check password length and exact confirmation.
 */
function fieldError(key: Field, values: typeof initial) {
  // STEP 1: Reject blank input before checking the email format.
  const value = values[key];
  if (!value.trim()) return 'هذا الحقل مطلوب';
  if (key === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) {
    return 'أدخل بريدًا إلكترونيًا صحيحًا';
  }

  // STEP 2: Compare the original strings, including any spaces.
  if (key === 'password' && value.length < 8) return 'استخدم ٨ أحرف على الأقل';
  if (key === 'confirmation' && value !== values.password) return 'كلمتا المرور غير متطابقتين';
  return '';
}

/**
 * Show the saved signup step inside the existing registration route.
 * 1. Wait for storage, show the active form and redirect after verification.
 * 2. Render the selected step, feedback and any pending challenge.
 */
export default function RegisterScreen() {
  // STEP 1: Release the signup form on submission and briefly confirm success before login.
  const registration = useRegister();
  const { ready, attempt, complete, error } = registration;
  const { colors } = useAppearance();
  const { styles, t } = useLanguage();
  const { width } = useWindowDimensions();
  const { setComplete } = registration;
  useEffect(() => {
    if (!complete) return;
    const timer = setTimeout(() => {
      setComplete(false);
      router.replace('/login');
    }, 1200);
    return () => clearTimeout(timer);
  }, [complete, setComplete]);
  let content;
  if (!ready) content = <ActivityIndicator color={colors.accent} />;
  else if (complete) content = (
    <View style={styles.header}>
      <SymbolView name={{ ios: 'checkmark.circle', android: 'check_circle', web: 'check_circle' }}
        size={52} tintColor={colors.accent} />
      <Text accessibilityLiveRegion="polite" style={[styles.title, { color: colors.ink }]}>
        {t('تم إنشاء حسابك بنجاح')}
      </Text>
    </View>
  );
  else if (attempt) content = (
    <VerificationForm {...registration} attempt={attempt} key={attempt.code_identifier + attempt.resendAt} />
  );
  else content = <SignupForm {...registration} />;

  // STEP 2: Render the inline challenge with the active form.
  return (
    <SafeAreaView style={[styles.page, { backgroundColor: colors.canvas }]}>
      <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={[styles.card, { backgroundColor: colors.surface, padding: width < 480 ? 20 : 34 }]}>
            {content}
            {!!error && (
              <Text accessibilityRole="alert" style={[styles.subtitle, { color: colors.error }]}>{t(error)}</Text>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

type Registration = ReturnType<typeof useRegister>;

/**
 * Present the registration form on the register screen.
 * 1. Keep the draft and visibility settings in memory.
 * 2. Show field errors after blur or a local submission attempt.
 * 3. Submit only a valid draft.
 */
function SignupForm({ loading, run, reset, verification }: Registration) {
  // STEP 1: Keep all form state local to this screen.
  const { colors } = useAppearance();
  const { styles, t, rtl } = useLanguage();
  const { width } = useWindowDimensions();
  const [values, setValues] = useState(initial);
  const [visited, setVisited] = useState<Partial<Record<Field, boolean>>>({});
  const [visible, setVisible] = useState<Partial<Record<Field, boolean>>>({});
  const [focused, setFocused] = useState<Field>();
  const valid = (Object.keys(initial) as Field[]).every(key => !fieldError(key, values));

  // STEP 2: Apply the appropriate input behavior and feedback for each field.
  function renderField(key: Field) {
    const secret = key === 'password' || key === 'confirmation';
    const email = key === 'email';
    const error = visited[key] && fieldError(key, values);
    const borderColor = error ? colors.error : focused === key ? colors.accent : colors.border;
    return (
      <View style={styles.field}>
        <Text style={[styles.label, { color: colors.ink }]}>{t(labels[key])}</Text>
        <View style={[styles.control, { borderColor }]}>
          {secret && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t(visible[key] ? 'إخفاء' : 'إظهار') + ' ' + t(labels[key])}
              onPress={() => setVisible(prev => ({ ...prev, [key]: !prev[key] }))}
              style={styles.toggle}>
              <SymbolView
                name={visible[key]
                  ? { ios: 'eye.slash', android: 'visibility_off', web: 'visibility_off' }
                  : { ios: 'eye', android: 'visibility', web: 'visibility' }}
                size={21} tintColor={colors.muted}
              />
            </Pressable>
          )}
          <TextInput
            editable={!loading}
            accessibilityLabel={t(labels[key])}
            value={values[key]}
            placeholder={t(hints[key])}
            placeholderTextColor={colors.muted}
            maxLength={secret ? 128 : email ? 254 : 80}
            autoCorrect={false}
            autoCapitalize={secret || email ? 'none' : 'words'}
            autoComplete={secret ? 'new-password' : email ? 'email' : key === 'first' ? 'given-name' : 'family-name'}
            keyboardType={email ? 'email-address' : 'default'}
            secureTextEntry={secret && !visible[key]}
            selectionColor={colors.accent}
            style={[styles.input, (email || secret) && styles.ltrInput, { color: colors.ink }]}
            onFocus={() => setFocused(key)}
            onBlur={() => {
              setFocused(undefined);
              setVisited(prev => ({ ...prev, [key]: true }));
            }}
            onChangeText={text => {
              setValues(prev => ({ ...prev, [key]: text }));
              reset();
            }}
          />
        </View>
        {error ? (
          <Text accessibilityLiveRegion="polite" style={[styles.error, { color: colors.error }]}>{t(error)}</Text>
        ) : null}
      </View>
    );
  }

  // STEP 3: Require the inline challenge and validate all fields before sending.
  const disabled = loading || !verification.ready;
  return (
    <>
      <View style={styles.header}>
        <View style={[styles.badge, { backgroundColor: colors.soft }]}>
          <SymbolView name={{ ios: 'person.badge.plus', android: 'person_add', web: 'person_add' }}
            tintColor={colors.accent} size={32} />
        </View>
        <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>{t('إنشاء حساب')}</Text>
        <Text style={[styles.subtitle, { color: colors.muted }]}>{t('أدخل بياناتك لإنشاء حساب جديد')}</Text>
      </View>
      <View style={width >= 360 ? styles.names : styles.stacked}>
        {renderField('first')}
        {renderField('last')}
      </View>
      {renderField('email')}
      {renderField('password')}
      {renderField('confirmation')}
      {verification.inline}
      <Pressable
        accessibilityRole="button"
        disabled={disabled}
        accessibilityState={{ busy: loading, disabled }}
        onPress={() => {
          Keyboard.dismiss();
          setVisited({ first: true, last: true, email: true, password: true, confirmation: true });
          if (valid) void run({ type: 'register', input: values });
        }}
        style={({ pressed }) => [styles.button, { marginTop: 0, backgroundColor: colors.accent, opacity: disabled ? 0.55 : pressed ? 0.8 : 1 }]}>
        <Text style={[styles.buttonText, { color: colors.surface }]}>
          {loading ? t('جارٍ الإرسال…') : t('إنشاء الحساب')}
        </Text>
        {loading ? <ActivityIndicator color={colors.surface} /> : (
          <SymbolView name={rtl
            ? { ios: 'arrow.left', android: 'arrow_back', web: 'arrow_back' }
            : { ios: 'arrow.right', android: 'arrow_forward', web: 'arrow_forward' }}
            tintColor={colors.surface} size={21} />
        )}
      </Pressable>
      <Link replace href="/login" style={[styles.subtitle, { color: colors.accent }]}>{t('لديك حساب؟ تسجيل الدخول')}</Link>
    </>
  );
}
