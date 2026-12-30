import { VersionFooter } from '../version';
import { normalizeUsername } from '@mustafaaldhaifi/auth-config';
import { AUTH_ERRORS } from '@mustafaaldhaifi/auth-types';
import { AuthLogo, useAuthFeatures } from '../provider';
import { Link, useFocusEffect } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView,
  Text, useWindowDimensions, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { TranslationKey } from '../constants/en';
import { RestoreAccountDialog } from '../components/auth/AccountDialogs';
import { GoogleAccess } from '../components/auth/GoogleAccess';
import { AuthInput } from '../components/auth/AuthInput';
import { ContactField, usePhoneDraft } from '../components/auth/ContactField';
import { useAppearance } from '../hooks/use-appearance';
import { errorKey, useLanguage } from '../hooks/use-language';
import { login, type Restoration, ApiError } from '../services/auth';
import { useAuth } from '../hooks/use-auth';
import { useTurnstile } from '../hooks/use-turnstile';

/**
 * Present the enabled sign-in methods.
 * 1. Keep credentials and validation feedback in this screen.
 * 2. Keep the cooldown across aliases when username sign-in is enabled.
 * 3. Offer enabled recovery and registration options and confirm eligible restorations.
 */
export default function LoginScreen() {
  const { AUTH_FEATURES, passwordEnabled, registrationEnabled, recoveryEnabled } = useAuthFeatures();
  // STEP 1: Never persist the password.
  const { signedIn } = useAuth();
  const { colors } = useAppearance();
  const { styles, t, rtl } = useLanguage();
  const { width } = useWindowDimensions();
  const [email, setEmail] = useState('');
  const { usernameLogin, emailLogin } = AUTH_FEATURES;
  const [preferPhone, setByPhone] = useState(!emailLogin && !usernameLogin);
  const byPhone = AUTH_FEATURES.phoneLogin && (preferPhone || (!emailLogin && !usernameLogin));
  const loginLabel = usernameLogin ? (emailLogin ? 'emailOrUsername' : 'username') : 'email';
  const draft = usePhoneDraft();
  const username = usernameLogin ? normalizeUsername(email) : null;
  const identifier = byPhone ? draft.number : username ?? email.trim().toLowerCase();
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState<TranslationKey | ''>('');
  const [restore, setRestore] = useState<Restoration>();
  useFocusEffect(useCallback(() => () => setRestore(undefined), []));
  const [loading, setLoading] = useState(false);
  const pending = useRef(false);

  // STEP 2: Use elapsed time so backgrounding the app does not extend the wait.
  const [retryAt, setRetryAt] = useState(0);
  const [limitedIdentifier, setLimitedIdentifier] = useState('');
  const [remaining, setRemaining] = useState(0);
  useEffect(() => {
    if (!retryAt) return;
    const timer = setInterval(() => {
      const seconds = Math.max(0, Math.ceil((retryAt - Date.now()) / 1000));
      setRemaining(seconds);
      if (!seconds) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [retryAt]);
  const waiting = remaining > 0 && (usernameLogin || !limitedIdentifier || limitedIdentifier === identifier);
  const verification = useTurnstile((!passwordEnabled && !AUTH_FEATURES.googleLogin) || loading || waiting || restore ? null : 'login');
  const disabled = !!restore || loading || waiting || !verification.ready;

  /**
   * Start one login request at a time.
   * 1. Reject duplicate taps and incomplete credentials.
   * 2. Submit once and keep Turnstile paused through navigation on success.
   * 3. Handle restoration separately from cooldowns and other login errors.
   */
  async function submit() {
    // STEP 1: Existing accounts need only a nonempty password.
    if (pending.current || disabled) return;
    if (byPhone && !identifier) return setError('invalidPhone');
    if (!byPhone && !username && (!emailLogin || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))) {
      return setError(usernameLogin ? (emailLogin ? 'invalidIdentifier' : 'invalidUsername') : 'invalidEmail');
    }
    if (!password) return setError('passwordRequired');
    Keyboard.dismiss();
    pending.current = true;
    setLoading(true);
    setError('');

    // STEP 2: The protected stack removes this screen after successful sign-in.
    try {
      const token = verification.consume();
      const firstName = await login(identifier, password, token);
      setPassword('');
      setVisible(false);
      signedIn(firstName);
    } catch (cause) {
      // STEP 3: Keep only the exact verified attempt until confirmation or cancellation.
      if (AUTH_FEATURES.accountRestoration && cause instanceof ApiError && cause.restoreBefore) {
        setRestore({ identifier, password, restore_before: cause.restoreBefore });
        setPassword('');
        setVisible(false);
      } else if (cause instanceof ApiError && (cause.code === AUTH_ERRORS.LOGIN_RATE_LIMITED || cause.code === AUTH_ERRORS.LOGIN_VALUE_LIMITED) && cause.retryAfter) {
        setLimitedIdentifier(cause.code === AUTH_ERRORS.LOGIN_VALUE_LIMITED ? identifier : '');
        setRemaining(cause.retryAfter);
        setRetryAt(Date.now() + cause.retryAfter * 1000);
      } else {
        setError(errorKey(cause, 'signInFailed'));
      }
      pending.current = false;
      setLoading(false);
    }
  }

  // STEP 3: Show only enabled methods and explain when none are available.
  return (
    <SafeAreaView style={[styles.page, { backgroundColor: colors.canvas }]}>
      <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={[styles.card, { backgroundColor: colors.surface, padding: width < 480 ? 20 : 34 }]}>
            <View style={styles.header}>
              <View style={[styles.badge, { backgroundColor: colors.soft }]}>
                <AuthLogo><SymbolView name={{ ios: 'person.circle', android: 'account_circle', web: 'account_circle' }}
                  tintColor={colors.accent} size={34} /></AuthLogo>
              </View>
              <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>{t('signIn')}</Text>
              {passwordEnabled && (
                <Text style={[styles.subtitle, { color: colors.muted }]}>{t(byPhone ? 'phonePrompt' : usernameLogin ? (emailLogin ? 'identifierPrompt' : 'usernamePrompt') : 'signInPrompt')}</Text>
              )}
            </View>
            {!passwordEnabled && !AUTH_FEATURES.googleLogin && <Text style={[styles.subtitle, { color: colors.muted }]}>{t('signInUnavailable')}</Text>}
            {passwordEnabled && <>
              <ContactField draft={draft} clearError={() => setError('')} purpose="login" byPhone={byPhone} disabled={loading}
                onToggle={() => { setByPhone(!byPhone); setError(''); setVisible(false); }}>
                <View style={[styles.control, { borderColor: colors.border }]}>
                  <AuthInput accessibilityLabel={t(loginLabel)} placeholder={t(usernameLogin ? loginLabel : 'emailPlaceholder')}
                    autoComplete={usernameLogin ? 'username' : 'email'} keyboardType={usernameLogin ? 'default' : 'email-address'} autoCorrect={false} autoCapitalize="none"
                    editable={!loading} value={email} maxLength={254}
                    onChangeText={text => { setEmail(text); setError(''); }} />
                </View>
              </ContactField>
              <View style={styles.field}>
                <Text style={[styles.label, { color: colors.ink }]}>{t('password')}</Text>
                <View style={[styles.control, { borderColor: colors.border }]}>
                  <Pressable accessibilityRole="button" style={styles.toggle}
                    accessibilityLabel={visible ? t('hidePassword') : t('showPassword')}
                    onPress={() => setVisible(!visible)}>
                    <SymbolView name={visible
                      ? { ios: 'eye.slash', android: 'visibility_off', web: 'visibility_off' }
                      : { ios: 'eye', android: 'visibility', web: 'visibility' }}
                      size={21} tintColor={colors.muted} />
                  </Pressable>
                  <AuthInput accessibilityLabel={t('password')} placeholder={t('passwordPlaceholder')}
                    autoComplete="current-password" autoCorrect={false} autoCapitalize="none"
                    editable={!loading} value={password} maxLength={128}
                    secureTextEntry={!visible} returnKeyType="go" onSubmitEditing={submit}
                    onChangeText={text => { setPassword(text); setError(''); }} />
                </View>
              </View>
            </>}
            {recoveryEnabled && (
              <Link href="/forgot-password" onPress={() => { setPassword(''); setVisible(false); setError(''); }}
                style={[styles.resendLink, { color: colors.accent, alignSelf: rtl ? 'flex-end' : 'flex-start' }]}>
                {t('forgotPassword')}
              </Link>
            )}
            {waiting ? (
              <Text style={[styles.subtitle, { color: colors.error }]}>
                {t(limitedIdentifier ? 'loginIdentifierRetryIn' : 'loginRetryIn', remaining)}
              </Text>
            ) : (passwordEnabled || AUTH_FEATURES.googleLogin) && verification.inline}
            {!!error && <Text accessibilityRole="alert" style={[styles.error, { color: colors.error }]}>{t(error)}</Text>}
            {passwordEnabled && (
              <Pressable accessibilityRole="button" accessibilityLabel={t('signIn')} disabled={disabled}
                onPress={submit} style={({ pressed }) => [styles.button, { marginTop: 0, backgroundColor: colors.accent, opacity: disabled ? 0.55 : pressed ? 0.8 : 1 }]}>
                {loading ? <ActivityIndicator color={colors.surface} /> :
                  <Text style={[styles.buttonText, { color: colors.surface }]}>{t('signIn')}</Text>}
              </Pressable>
            )}
            {restore && <RestoreAccountDialog confirmation={restore} close={failure => {
              setRestore(undefined);
              setError(failure ?? '');
            }} />}
            {AUTH_FEATURES.googleLogin && (
              <GoogleAccess source="login" verification={verification} disabled={disabled} clearError={() => setError('')} />
            )}
            {registrationEnabled && (
              <Link replace href="/register" style={[styles.subtitle, { color: colors.accent }]}>{t('signUpLink')}</Link>
            )}
          </View>
          <VersionFooter />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
