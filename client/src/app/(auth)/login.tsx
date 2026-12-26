import { Link } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useRef, useState } from 'react';
import {
  ActivityIndicator, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView,
  Text, TextInput, useWindowDimensions, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { TranslationKey } from '@/constants/en';
import { useAppearance } from '@/hooks/use-appearance';
import { errorKey, useLanguage } from '@/hooks/use-language';
import { login } from '@/services/auth/login';
import { useAuth } from '@/hooks/use-auth';
import { useTurnstile } from '@/hooks/use-turnstile';

/**
 * Present email sign-in using the registration screen's layout.
 * 1. Keep credentials and validation feedback in this screen.
 * 2. Offer sign-in, recovery and registration.
 */
export default function LoginScreen() {
  // STEP 1: Never persist the password.
  const { signedIn } = useAuth();
  const { colors } = useAppearance();
  const { styles, t, rtl } = useLanguage();
  const { width } = useWindowDimensions();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState<TranslationKey | ''>('');
  const [loading, setLoading] = useState(false);
  const pending = useRef(false);
  const verification = useTurnstile(loading ? null : 'login');
  const disabled = loading || !verification.ready;

  /**
   * Start one login request at a time.
   * 1. Reject duplicate taps and incomplete credentials.
   * 2. Complete Turnstile before signing in and opening Home.
   * 3. Report failures inline and release the request lock.
   */
  async function submit() {
    // STEP 1: Existing accounts need only a nonempty password.
    if (pending.current || disabled) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError('invalidEmail');
    if (!password) return setError('passwordRequired');
    Keyboard.dismiss();
    pending.current = true;
    setLoading(true);
    setError('');

    // STEP 2: Consume the preloaded token before sending credentials.
    try {
      const token = verification.consume();
      await login(email, password, token);
      setPassword('');
      setVisible(false);
      signedIn();
    } catch (cause) {
      // STEP 3: Keep the form available for a retry.
      setError(errorKey(cause, 'signInFailed'));
    } finally {
      pending.current = false;
      setLoading(false);
    }
  }

  // STEP 2: Keep the submit button reachable when the keyboard is open.
  return (
    <SafeAreaView style={[styles.page, { backgroundColor: colors.canvas }]}>
      <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={[styles.card, { backgroundColor: colors.surface, padding: width < 480 ? 20 : 34 }]}>
            <View style={styles.header}>
              <View style={[styles.badge, { backgroundColor: colors.soft }]}>
                <SymbolView name={{ ios: 'person.circle', android: 'account_circle', web: 'account_circle' }}
                  tintColor={colors.accent} size={34} />
              </View>
              <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>{t('signIn')}</Text>
              <Text style={[styles.subtitle, { color: colors.muted }]}>{t('signInPrompt')}</Text>
            </View>
            <View style={styles.field}>
              <Text style={[styles.label, { color: colors.ink }]}>{t('email')}</Text>
              <View style={[styles.control, { borderColor: colors.border }]}>
                <TextInput accessibilityLabel={t('email')}
                  autoComplete="email" keyboardType="email-address" autoCorrect={false} autoCapitalize="none"
                  editable={!loading} value={email} maxLength={254} placeholderTextColor={colors.muted}
                  style={[styles.input, styles.ltrInput, { color: colors.ink }]}
                  onChangeText={text => { setEmail(text); setError(''); }} />
              </View>
            </View>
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
                <TextInput accessibilityLabel={t('password')}
                  autoComplete="current-password" autoCorrect={false} autoCapitalize="none"
                  editable={!loading} value={password} maxLength={128} placeholderTextColor={colors.muted}
                  secureTextEntry={!visible} returnKeyType="go" onSubmitEditing={submit}
                  style={[styles.input, styles.ltrInput, { color: colors.ink }]}
                  onChangeText={text => { setPassword(text); setError(''); }} />
              </View>
            </View>
            <Link href="/forgot-password" onPress={() => { setPassword(''); setVisible(false); setError(''); }}
              style={[styles.resendLink, { color: colors.accent, alignSelf: rtl ? 'flex-end' : 'flex-start' }]}>
              {t('forgotPassword')}
            </Link>
            {verification.inline}
            {!!error && <Text accessibilityRole="alert" style={[styles.error, { color: colors.error }]}>{t(error)}</Text>}
            <Pressable accessibilityRole="button" accessibilityLabel={t('signIn')} disabled={disabled}
              onPress={submit} style={({ pressed }) => [styles.button, { marginTop: 0, backgroundColor: colors.accent, opacity: disabled ? 0.55 : pressed ? 0.8 : 1 }]}>
              {loading ? <ActivityIndicator color={colors.surface} /> :
                <Text style={[styles.buttonText, { color: colors.surface }]}>{t('signIn')}</Text>}
            </Pressable>
            <Link replace href="/register" style={[styles.subtitle, { color: colors.accent }]}>{t('signUpLink')}</Link>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
