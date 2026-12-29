import { publicAuth } from '../../public-auth';
import { AUTH_ERRORS } from '@mustafaaldhaifi/auth-types';
import { useAuthFeatures } from '../../provider';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import type { TranslationKey } from '../../constants/en';
import { useAppearance } from '../../hooks/use-appearance';
import { useAuth } from '../../hooks/use-auth';
import { errorKey, useLanguage } from '../../hooks/use-language';
import { useTurnstile } from '../../hooks/use-turnstile';
import { loginWithGoogle, type Restoration, ApiError } from '../../services/auth';
import { RestoreAccountDialog } from './AccountDialogs';
import { AuthInput } from './AuthInput';
import { GoogleButton } from './GoogleButton';

const clientId = publicAuth.GOOGLE_WEB_CLIENT_ID?.trim();
type Props = {
  username?: string;
  source: 'login' | 'register';
  verification: ReturnType<typeof useTurnstile>;
  disabled: boolean;
  clearError: () => void;
};

/**
 * Use the same Google flow from either form.
 * 1. Keep the credential in memory only while confirmation is pending.
 * 2. Exchange the identity or request explicit confirmation for linking or restoration.
 * 3. Offer recovery only when email recovery is enabled.
 */
export function GoogleAccess({ username, source, verification, disabled, clearError }: Props) {
  const { AUTH_FEATURES, passwordEnabled, recoveryEnabled } = useAuthFeatures();
  // STEP 1: Discard the pending link on cancellation or loss of focus.
  const { colors } = useAppearance();
  const { styles, t } = useLanguage();
  const { signedIn } = useAuth();
  const [restore, setRestore] = useState<Restoration>();
  const [link, setLink] = useState<{ token: string; email: string }>();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<TranslationKey | ''>('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const focused = useRef(false);
  const confirmation = useTurnstile(link && !busy ? 'login' : null);
  const clearLink = useCallback(() => {
    setLink(undefined);
    setPassword('');
    setError('');
  }, []);
  useFocusEffect(useCallback(() => {
    focused.current = true;
    return () => { focused.current = false; setRestore(undefined); clearLink(); };
  }, [clearLink]));

  // STEP 2: Only a verified Google credential may trigger the link prompt.
  /**
   * Exchange one credential at a time.
   * 1. Consume the appropriate form challenge and submit.
   * 2. Open the session or handle a verified restoration or collision.
   * 3. Refresh the consumed challenge after an unsuccessful exchange.
   */
  async function submit(token: string) {
    // STEP 1: Never attach signup fields to a password confirmation.
    if (!focused.current || pending.current || (!link && disabled)) return;
    if (link && (!password || !confirmation.ready)) return;
    pending.current = true;
    setBusy(true);
    setError('');
    clearError();
    Keyboard.dismiss();
    try {
      const challenge = (link ? confirmation : verification).consume();
      const firstName = await loginWithGoogle(token, link ? 'login' : source, challenge, link ? password : undefined, link ? undefined : username);
      // STEP 2: Both platforms have saved the session before switching screens.
      signedIn(firstName);
    } catch (cause) {
      if (!focused.current) return;
      if (AUTH_FEATURES.accountRestoration && cause instanceof ApiError && cause.restoreBefore) {
        clearLink();
        setRestore({ provider: 'google', id_token: token, restore_before: cause.restoreBefore });
      } else if (!link && cause instanceof ApiError && cause.code === AUTH_ERRORS.GOOGLE_LINK_REQUIRED && cause.linkEmail) {
        setLink({ token, email: cause.linkEmail });
      } else {
        if (link && cause instanceof ApiError && (cause.code === AUTH_ERRORS.GOOGLE_INVALID || cause.code === AUTH_ERRORS.GOOGLE_CONFLICT)) clearLink();
        setError(errorKey(cause, 'googleFailed'));
      }
      // STEP 3: A failed link remounts its own challenge when busy clears.
      if (!link) verification.retry();
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  // STEP 3: Use a distinct confirmation field and leave existing account details intact.
  const feedback = !!error && <Text accessibilityRole="alert" style={[styles.error, { color: colors.error }]}>{t(error)}</Text>;
  const blocked = busy || !confirmation.ready || !password;
  return (
    <>
      {passwordEnabled && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
          <Text style={{ color: colors.muted }}>{t('authOr')}</Text>
          <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
        </View>
      )}
      {clientId ? (
        <GoogleButton clientId={clientId} disabled={disabled || busy || !!link || !!restore}
          onToken={submit} onFailure={() => setError('googleFailed')} />
      ) : (
        <View accessibilityRole="button" accessibilityState={{ disabled: true }}
          style={[styles.control, { justifyContent: 'center', borderColor: colors.border }]}>
          <Text style={[styles.label, { color: colors.muted }]}>{t('googleContinue')}</Text>
        </View>
      )}
      {!link && (busy ? <ActivityIndicator color={colors.accent} /> : feedback)}
      {restore && <RestoreAccountDialog confirmation={restore} close={failure => {
        setRestore(undefined);
        setError(failure ?? '');
      }} />}
      {link && (
        <Modal transparent animationType="fade" onRequestClose={() => { if (!busy) clearLink(); }}>
          <KeyboardAvoidingView style={[styles.page, { backgroundColor: 'rgba(0,0,0,0.55)' }]}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
              <View style={[styles.card, { backgroundColor: colors.surface, padding: 24 }]}>
                <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>{t('googleLinkTitle')}</Text>
                <Text selectable style={[styles.subtitle, { color: colors.accent }]}>{link.email}</Text>
                <Text style={[styles.subtitle, { color: colors.muted }]}>{t('googleLinkPrompt')}</Text>
                <View style={[styles.control, { borderColor: colors.border }]}>
                  <AuthInput accessibilityLabel={t('password')} placeholder={t('passwordPlaceholder')}
                    autoComplete="current-password" secureTextEntry editable={!busy} maxLength={128}
                    value={password} onChangeText={value => { setPassword(value); setError(''); }}
                    onSubmitEditing={() => submit(link.token)} />
                </View>
                {confirmation.inline}
                {feedback}
                <Pressable accessibilityRole="button" disabled={blocked} onPress={() => submit(link.token)}
                  style={[styles.button, { backgroundColor: colors.accent, opacity: blocked ? 0.55 : 1 }]}>
                  {busy ? <ActivityIndicator color={colors.surface} /> :
                    <Text style={[styles.buttonText, { color: colors.surface }]}>{t('googleLinkAction')}</Text>}
                </Pressable>
                {recoveryEnabled && AUTH_FEATURES.emailLogin && (
                  <Pressable accessibilityRole="link" disabled={busy}
                    onPress={() => { clearLink(); router.push('/forgot-password'); }}>
                    <Text style={[styles.subtitle, { color: colors.accent }]}>{t('forgotPassword')}</Text>
                  </Pressable>
                )}
                <Pressable accessibilityRole="button" disabled={busy} onPress={clearLink}>
                  <Text style={[styles.subtitle, { color: colors.muted }]}>{t('cancel')}</Text>
                </Pressable>
              </View>
            </ScrollView>
          </KeyboardAvoidingView>
        </Modal>
      )}
    </>
  );
}
