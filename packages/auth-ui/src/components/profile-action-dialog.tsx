import { publicAuth } from '../public-auth';
import { AUTH_ERRORS } from '@mustafaaldhaifi/auth-types';
import { parseDigits } from 'libphonenumber-js';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, View,
} from 'react-native';

import type { TranslationKey } from '../constants/en';
import { useAppearance } from '../hooks/use-appearance';
import { useAuth } from '../hooks/use-auth';
import { errorKey, useLanguage } from '../hooks/use-language';
import { useTurnstile } from '../hooks/use-turnstile';
import {
  type Attempt, confirmGoogleLink, previewGoogleLink, requestProfilePhone,
  verifyProfilePhone, requestRecovery, resetPassword, ApiError, clearSession,
  SessionEnded,
} from '../services/auth';
import { AuthInput } from './auth/AuthInput';
import { usePhoneDraft } from './auth/ContactField';
import { GoogleButton } from './auth/GoogleButton';
import { PhoneField } from './auth/PhoneField';

const titles = { phone: 'addPhone', password: 'addPassword', google: 'googleLinkTitle' } as const;
export type ProfileAction = keyof typeof titles;
type Props = {
  action: ProfileAction;
  email: string | null;
  hasPassword: boolean;
  onClose: () => void;
  onSaved: () => void;
};
const clientId = publicAuth.GOOGLE_WEB_CLIENT_ID?.trim();

/**
 * Add a missing contact or sign-in method without leaving the protected screen.
 * 1. Keep credentials local and track code deadlines independently of rendering.
 * 2. Bind each submission to the active action and its server response.
 * 3. Present only the controls required by the current step.
 */
export function ProfileActionDialog({ action, email, hasPassword, onClose, onSaved }: Props) {
  // STEP 1: Closing the dialog discards its draft, code and Google credential.
  const { colors } = useAppearance();
  const { styles, t } = useLanguage();
  const { signedOut } = useAuth();
  const draft = usePhoneDraft();
  const [attempt, setAttempt] = useState<Attempt>();
  const [google, setGoogle] = useState<{ email: string; token: string }>();
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState<TranslationKey | ''>('');
  const [busy, setBusy] = useState(false);
  const [complete, setComplete] = useState(false);
  const pending = useRef(false);
  const [now, setNow] = useState(Date.now);
  const [retryAt, setRetryAt] = useState(0);
  const remaining = Math.max(0, Math.ceil((retryAt - now) / 1000));
  const expired = !!attempt && now >= Date.parse(attempt.expire_at);
  const addingPassword = action === 'password';
  const linking = action === 'google';
  const challenge = useTurnstile(addingPassword && !remaining && !busy && !complete ? 'forgot-password' : null);
  const canSend = !busy && !remaining && (!addingPassword || challenge.ready);
  const ticking = !complete && (remaining > 0 || (!!attempt && !expired));
  useEffect(() => {
    if (!ticking) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [ticking]);

  // STEP 2: The profile never submits a replacement email or a target user ID.
  /**
   * Complete one step while preventing concurrent submissions.
   * 1. Validate the selected step and acquire the request lock.
   * 2. Preview Google, request a code or confirm the active operation.
   * 3. End revoked sessions or refresh the profile after a successful addition.
   * 4. Keep recoverable errors in the dialog and release the lock.
   */
  async function submit(step: 'select' | 'send' | 'confirm', token?: string) {
    // STEP 1: A resend must target the original contact.
    if (pending.current || complete || (step === 'send' && !canSend)) return;
    if (step === 'send' && action === 'phone' && !attempt && !draft.number) return setError('invalidPhone');
    if (step === 'confirm') {
      if (!linking && (!attempt || Date.now() >= Date.parse(attempt.expire_at))) return setError('codeExpired');
      if (!linking && code.length !== 6) return setError('sixDigitCodeRequired');
      if (linking && !password) return setError('passwordRequired');
      if (addingPassword && (password.length < 8 || !password.trim())) return setError('passwordTooShort');
      if (addingPassword && password !== confirmation) return setError('passwordMismatch');
    }
    pending.current = true;
    setBusy(true);
    setError('');
    Keyboard.dismiss();
    try {
      // STEP 2: Only the server-verified Google email is displayed for confirmation.
      if (step === 'select' && token) {
        setGoogle({ token, email: await previewGoogleLink(token) });
        return;
      }
      if (step === 'send') {
        if (addingPassword && !email) return setError('invalidEmail');
        const next = addingPassword && email
          ? await requestRecovery(email, challenge.consume())
          : await requestProfilePhone(attempt?.identifier ?? draft.number);
        setAttempt(next);
        setCode('');
        setNow(Date.now());
        setRetryAt(next.resendAt);
        return;
      }
      // STEP 3: Password recovery revokes all sessions, including this one.
      if (addingPassword && attempt) {
        await resetPassword(attempt, code, password);
        setComplete(true);
        setPassword('');
        setConfirmation('');
        setCode('');
        await clearSession().catch(() => signedOut());
        return;
      }
      if (linking && google) await confirmGoogleLink(google.token, password);
      else if (action === 'phone' && attempt) await verifyProfilePhone(attempt, code);
      else return;
      onSaved();
    } catch (cause) {
      // STEP 4: Allow a fresh credential if the selected Google token expired.
      if (cause instanceof SessionEnded) return signedOut();
      if (cause instanceof ApiError) {
        if (cause.code === AUTH_ERRORS.RECOVERY_COOLDOWN) { setNow(Date.now()); setRetryAt(Date.now() + 30000); }
        if (cause.code === AUTH_ERRORS.USER_PHONE_REGISTERED) return setError('profilePhoneTaken');
        if (cause.code === AUTH_ERRORS.GOOGLE_INVALID || cause.code === AUTH_ERRORS.GOOGLE_CONFLICT) { setGoogle(undefined); setPassword(''); }
        if (cause.code === AUTH_ERRORS.GOOGLE_CONFLICT) return setError('profileGoogleTaken');
      }
      setError(errorKey(cause, 'requestFailed'));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  // STEP 3: Keep long email addresses and the submit button reachable on small screens.
  const prompt = linking ? google ? 'profileGoogleConfirm' : 'profileGoogleHint'
    : addingPassword ? attempt ? 'resetCodeInstructions' : 'profilePasswordHint'
    : attempt ? 'profilePhoneSent' : 'profilePhoneHint';
  const contact = google?.email ?? attempt?.identifier ?? (addingPassword ? email : null);
  const confirm = !!google || (!!attempt && !expired);
  const button = google ? 'profileLink' : confirm ? addingPassword ? 'savePassword' : 'verifyCode'
    : remaining ? 'resendInSeconds' : attempt ? 'resendCode' : 'sendProfileCode';
  const disabled = confirm ? busy : !canSend;
  const close = complete ? signedOut : onClose;
  return (
    <Modal transparent animationType="fade" onRequestClose={() => { if (!busy) close(); }}>
      <KeyboardAvoidingView style={[styles.page, { backgroundColor: 'rgba(0,0,0,0.55)' }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={[styles.card, { backgroundColor: colors.surface, padding: 22 }]}>
            <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>{t(titles[action])}</Text>
            <Text style={[styles.subtitle, { color: colors.muted }]}>
              {t(complete ? 'profilePasswordSaved' : expired ? 'expiredCodeRequestNew' : prompt)}
            </Text>
            {!!contact && !complete && (
              <Text selectable style={[styles.subtitle, { color: colors.accent, writingDirection: 'ltr' }]}>{contact}</Text>
            )}
            {action === 'phone' && !attempt && (
              <PhoneField country={draft.country} phone={draft.phone} valid={!!draft.number} disabled={busy}
                onCountryChange={value => { draft.setCountry(value); setError(''); }}
                onChange={value => { draft.setPhone(value); setError(''); }} />
            )}
            {linking && !google && (clientId && hasPassword ? (
              <GoogleButton clientId={clientId} disabled={busy} onToken={token => submit('select', token)}
                onFailure={() => setError('googleFailed')} />
            ) : <Text style={[styles.subtitle, { color: colors.muted }]}>
              {t(hasPassword ? 'googleUnavailable' : 'profilePasswordNeeded')}
            </Text>)}
            {attempt && !expired && !complete && (
              <AuthInput accessibilityLabel={t('verificationCode')} autoComplete="one-time-code" kind="code"
                keyboardType="number-pad" placeholder="000000" editable={!busy} value={code}
                onChangeText={value => { setCode(parseDigits(value).slice(0, 6)); setError(''); }} />
            )}
            {confirm && !complete && (linking || addingPassword) && (
              <View style={[styles.control, { borderColor: colors.border }]}>
                <AuthInput secureTextEntry editable={!busy} maxLength={128} value={password}
                  accessibilityLabel={t(linking ? 'password' : 'newPassword')}
                  placeholder={t(linking ? 'passwordPlaceholder' : 'passwordLengthHint')}
                  autoComplete={linking ? 'current-password' : 'new-password'}
                  onChangeText={value => { setPassword(value); setError(''); }} />
              </View>
            )}
            {addingPassword && confirm && !complete && (
              <View style={[styles.control, { borderColor: colors.border }]}>
                <AuthInput secureTextEntry editable={!busy} maxLength={128} value={confirmation}
                  accessibilityLabel={t('confirmPassword')} placeholder={t('confirmPasswordPlaceholder')}
                  autoComplete="new-password" onChangeText={value => { setConfirmation(value); setError(''); }} />
              </View>
            )}
            {addingPassword && !remaining && !complete && challenge.inline}
            {!!error && <Text accessibilityRole="alert" style={[styles.error, { color: colors.error }]}>{t(error)}</Text>}
            {!complete && (!linking || !!google) && (
              <Pressable accessibilityRole="button" disabled={disabled} onPress={() => submit(confirm ? 'confirm' : 'send')}
                style={[styles.button, { backgroundColor: colors.accent, opacity: disabled ? 0.55 : 1 }]}>
                {busy ? <ActivityIndicator color={colors.surface} /> :
                  <Text style={[styles.buttonText, { color: colors.surface }]}>{t(button, remaining)}</Text>}
              </Pressable>
            )}
            {attempt && confirm && !complete && (
              <Pressable accessibilityRole="button" disabled={!canSend} onPress={() => submit('send')}>
                <Text style={[styles.subtitle, { color: canSend ? colors.accent : colors.muted }]}>
                  {remaining ? t('resendInSeconds', remaining) : t('resendCode')}
                </Text>
              </Pressable>
            )}
            <Pressable accessibilityRole="button" disabled={busy} onPress={close}>
              <Text style={[styles.subtitle, { color: complete ? colors.accent : colors.muted }]}>
                {t(complete ? 'signIn' : 'cancel')}
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}
