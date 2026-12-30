import { VersionFooter } from '../version';
import { normalizeUsername } from '@mustafaaldhaifi/auth-config';
import { AuthLogo, useAuthFeatures } from '../provider';
import { Link, router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView,
  Text, useWindowDimensions, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ContactField, usePhoneDraft } from '../components/auth/ContactField';
import { GoogleAccess } from '../components/auth/GoogleAccess';
import { AuthInput } from '../components/auth/AuthInput';
import { useAppearance } from '../hooks/use-appearance';
import { useLanguage } from '../hooks/use-language';
import { VerificationForm } from '../components/auth/VerificationForm';
import { useRegister } from '../hooks/use-register';

const initial = { username: '', first: '', last: '', email: '', password: '', confirmation: '' };
type Field = keyof typeof initial;
const labels = {
  username: 'username',
  first: 'firstName', last: 'lastName', email: 'email',
  password: 'password', confirmation: 'confirmPassword',
} as const;
const hints = {
  username: 'usernameHint',
  first: 'firstNamePlaceholder', last: 'lastNamePlaceholder', email: 'emailPlaceholder',
  password: 'passwordLengthHint', confirmation: 'confirmPasswordPlaceholder',
} as const;

/**
 * Validate the draft locally without changing the password.
 * 1. Apply the username policy separately from required contact fields.
 * 2. Check password length and exact confirmation.
 */
function fieldError(key: Field, values: typeof initial, usernameRequired: boolean) {
  // STEP 1: Reject blank input before checking the email format.
  const value = values[key];
  if (key === 'username') {
    if (!value) return usernameRequired ? 'usernameRequired' : '';
    return normalizeUsername(value) ? '' : 'invalidUsername';
  }
  if (!value.trim()) return 'requiredField';
  if (key === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) {
    return 'invalidEmailField';
  }

  // STEP 2: Compare the original strings, including any spaces.
  if (key === 'password' && value.length < 8) return 'passwordTooShortField';
  if (key === 'confirmation' && value !== values.password) return 'passwordMismatchField';
  return '';
}

/**
 * Show the saved signup step inside the existing registration route.
 * 1. Wait for storage, show the active form and redirect after verification.
 * 2. Render the selected step, feedback and any pending challenge.
 */
export default function RegisterScreen() {
  const { AUTH_FEATURES, recoveryEnabled } = useAuthFeatures();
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
        {t('accountCreated')}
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
            {recoveryEnabled && AUTH_FEATURES.emailLogin && error === 'emailAlreadyRegistered' && (
              <Link href="/forgot-password" style={[styles.subtitle, { color: colors.accent }]}>
                {t('addPasswordViaRecovery')}
              </Link>
            )}
          </View>
          <VersionFooter />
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
 * 3. Require contact details only for code-based signup.
 */
function SignupForm({ byPhone, setByPhone, loading, run, reset, verification }: Registration) {
  const { AUTH_FEATURES, contactPasswordEnabled, usernameOnly } = useAuthFeatures();
  const passwordEnabled = contactPasswordEnabled || usernameOnly;
  const usernameRequired = usernameOnly || AUTH_FEATURES.usernameRequired;
  // STEP 1: Keep all form state local to this screen.
  const { colors } = useAppearance();
  const { styles, t, rtl } = useLanguage();
  const { width } = useWindowDimensions();
  const [values, setValues] = useState(initial);
  const [visited, setVisited] = useState<Partial<Record<Field, boolean>>>({});
  const [visible, setVisible] = useState<Partial<Record<Field, boolean>>>({});
  const [focused, setFocused] = useState<Field>();
  const draft = usePhoneDraft();
  const valid = (Object.keys(initial) as Field[]).every(key =>
    key === 'email' && usernameOnly ? true : key === 'email' && byPhone ? !!draft.number : !fieldError(key, values, usernameRequired));

  // STEP 2: Apply the appropriate input behavior and feedback for each field.
  function renderField(key: Field) {
    const secret = key === 'password' || key === 'confirmation';
    const email = key === 'email';
    const username = key === 'username';
    const label = username && !usernameRequired ? 'optionalUsername' : labels[key];
    const error = visited[key] && fieldError(key, values, usernameRequired);
    const borderColor = error ? colors.error : focused === key ? colors.accent : colors.border;
    const control = (
      <>
        <View style={[styles.control, { borderColor }]}>
          {secret && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t(visible[key] ? 'hide' : 'show') + ' ' + t(labels[key])}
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
          <AuthInput
            kind={username || email || secret ? 'credential' : 'name'}
            editable={!loading}
            accessibilityLabel={t(label)}
            value={values[key]}
            placeholder={t(hints[key])}
            maxLength={username ? 30 : secret ? 128 : email ? 254 : 80}
            autoCorrect={false}
            autoCapitalize={username || secret || email ? 'none' : 'words'}
            autoComplete={username ? 'username' : secret ? 'new-password' : email ? 'email' : key === 'first' ? 'given-name' : 'family-name'}
            keyboardType={email ? 'email-address' : 'default'}
            secureTextEntry={secret && !visible[key]}
            selectionColor={colors.accent}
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
      </>
    );
    if (email) {
      return (
        <ContactField draft={draft} clearError={reset} purpose="register" byPhone={byPhone} disabled={loading}
          onToggle={() => { setByPhone(!byPhone); reset(); setVisible({}); }}>
          {control}
        </ContactField>
      );
    }
    return (
      <View style={styles.field}>
        <Text style={[styles.label, { color: colors.ink }]}>{t(label)}</Text>
        {control}
      </View>
    );
  }

  // STEP 3: Challenge both flows and omit contact fields for username-only signup.
  const disabled = loading || !verification.ready;
  return (
    <>
      <View style={styles.header}>
        <View style={[styles.badge, { backgroundColor: colors.soft }]}>
          <AuthLogo><SymbolView name={{ ios: 'person.badge.plus', android: 'person_add', web: 'person_add' }}
            tintColor={colors.accent} size={32} /></AuthLogo>
        </View>
        <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>{t('createAccountTitle')}</Text>
        {passwordEnabled && (
          <Text style={[styles.subtitle, { color: colors.muted }]}>{t(usernameOnly ? 'usernameSignupPrompt' : byPhone ? 'phoneDeliveryNotice' : 'createAccountPrompt')}</Text>
        )}
      </View>
      {passwordEnabled && (
        <View style={width >= 360 ? styles.names : styles.stacked}>
          {renderField('first')}
          {renderField('last')}
        </View>
      )}
      {AUTH_FEATURES.usernameLogin && renderField('username')}
      {passwordEnabled && <>
        {!usernameOnly && renderField('email')}
        {byPhone && visited.email && !draft.number && !draft.phone && (
          <Text accessibilityRole="alert" style={[styles.error, { color: colors.error }]}>{t('invalidPhone')}</Text>
        )}
        {renderField('password')}
        {renderField('confirmation')}
      </>}
      {verification.inline}
      {passwordEnabled && (
        <Pressable
          accessibilityRole="button"
          disabled={disabled}
          accessibilityState={{ busy: loading, disabled }}
          onPress={() => {
            Keyboard.dismiss();
            setVisited({ username: true, first: true, last: true, email: true, password: true, confirmation: true });
            if (!valid) return;
            const names = { first: values.first, last: values.last, password: values.password };
            void run({ type: 'register', input: usernameOnly ? {
              ...names, username: values.username,
            } : {
              ...names,
              ...(AUTH_FEATURES.usernameLogin && values.username && { username: values.username }),
              identifier: byPhone ? draft.number : values.email.trim().toLowerCase(),
            } });
          }}
          style={({ pressed }) => [styles.button, { marginTop: 0, backgroundColor: colors.accent, opacity: disabled ? 0.55 : pressed ? 0.8 : 1 }]}>
          <Text style={[styles.buttonText, { color: colors.surface }]}>
            {loading ? t(usernameOnly ? 'creatingAccount' : 'sending') : t('createAccount')}
          </Text>
          {loading ? <ActivityIndicator color={colors.surface} /> : (
            <SymbolView name={rtl
              ? { ios: 'arrow.left', android: 'arrow_back', web: 'arrow_back' }
              : { ios: 'arrow.right', android: 'arrow_forward', web: 'arrow_forward' }}
              tintColor={colors.surface} size={21} />
          )}
        </Pressable>
      )}
      {AUTH_FEATURES.googleLogin && (
        <GoogleAccess source="register" username={AUTH_FEATURES.usernameLogin ? values.username : undefined} verification={verification} disabled={disabled} clearError={reset} />
      )}
      <Link replace href="/login" style={[styles.subtitle, { color: colors.accent }]}>{t('signInLink')}</Link>
    </>
  );
}
