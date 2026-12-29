import { publicAuth } from '../../public-auth';
import { AUTH_ERRORS } from '@mustafaaldhaifi/auth-types';
import { useAuthFeatures } from '../../provider';
import { useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, View,
} from 'react-native';

import type { TranslationKey } from '../../constants/en';
import { useAppearance } from '../../hooks/use-appearance';
import { useAuth } from '../../hooks/use-auth';
import { errorKey, useLanguage } from '../../hooks/use-language';
import { useTurnstile } from '../../hooks/use-turnstile';
import {
  restoreAccount, type Restoration, deleteAccount, type Profile, ApiError, restoreTime,
  clearSession, SessionEnded,
} from '../../services/auth';
import { AuthInput } from './AuthInput';
import { GoogleButton } from './GoogleButton';

const clientId = publicAuth.GOOGLE_WEB_CLIENT_ID?.trim();

type DialogProps = {
  title: TranslationKey;
  hint: TranslationKey;
  deadline?: string | null;
  children?: ReactNode;
  error: TranslationKey | '';
  busy: boolean;
  disabled?: boolean;
  confirm: TranslationKey;
  submit: () => void;
  close: () => void;
};

function AccountDialog({ title, hint, deadline, children, error, busy, disabled, confirm, submit, close }: DialogProps) {
  const { colors } = useAppearance();
  const { styles, t, language } = useLanguage();
  const color = confirm === 'deleteConfirm' ? colors.error : colors.accent;
  const blocked = busy || disabled;
  return (
    <Modal transparent animationType="fade" onRequestClose={() => { if (!busy) close(); }}>
      <KeyboardAvoidingView style={[styles.page, { backgroundColor: 'rgba(0,0,0,0.55)' }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={[styles.card, { backgroundColor: colors.surface, padding: 22 }]}>
            <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>{t(title)}</Text>
            <Text style={[styles.subtitle, { color: colors.muted }]}>{t(hint)}</Text>
            {!!deadline && (
              <View style={{ gap: 5, padding: 14, borderRadius: 14, backgroundColor: colors.soft }}>
                <Text style={[styles.subtitle, { color: colors.ink }]}>{t('restoreBefore')}</Text>
                <Text style={[styles.subtitle, { color: colors.accent, fontWeight: '700' }]}>
                  {new Date(restoreTime(deadline)).toLocaleString(language, {
                    year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit',
                    second: '2-digit', timeZoneName: 'short',
                  })}
                </Text>
              </View>
            )}
            {children}
            {!!error && <Text accessibilityRole="alert" style={[styles.error, { color: colors.error }]}>{t(error)}</Text>}
            <Pressable accessibilityRole="button" disabled={blocked} onPress={submit}
              style={({ pressed }) => [styles.button, { backgroundColor: color, opacity: blocked ? 0.55 : pressed ? 0.8 : 1 }]}>
              {busy ? <ActivityIndicator color={colors.surface} /> :
                <Text style={[styles.buttonText, { color: colors.surface }]}>{t(confirm)}</Text>}
            </Pressable>
            {confirm !== 'signIn' && (
              <Pressable accessibilityRole="button" disabled={busy} onPress={close} style={{ paddingVertical: 10 }}>
                <Text style={[styles.subtitle, { color: colors.muted }]}>{t('cancel')}</Text>
              </Pressable>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/**
 * Request logical deletion using the credential required by the profile.
 * 1. Keep the selected credential in memory until explicit confirmation.
 * 2. Submit once, then clear local state only after server confirmation.
 * 3. Show a deadline only when restoration is available or allow a corrected credential.
 */
export function DeleteAccountDialog({ profile, close }: { profile: Profile; close: () => void }) {
  const { AUTH_FEATURES } = useAuthFeatures();
  // STEP 1: Selecting a Google identity never submits the deletion request.
  const { colors } = useAppearance();
  const { styles, t } = useLanguage();
  const { signedOut } = useAuth();
  const [password, setPassword] = useState('');
  const [token, setToken] = useState('');
  const [deadline, setDeadline] = useState<string | null>();
  const [error, setError] = useState<TranslationKey | ''>('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const missing = profile.has_password ? !password : !token;

  /**
   * Confirm deletion without replaying a successful request.
   * 1. Lock the action and submit only the chosen proof.
   * 2. Clear credentials and handle local storage failures separately.
   * 3. End invalid sessions or allow another attempt after rejection.
   */
  async function submit() {
    // STEP 1: Prevent double taps while the session refreshes.
    if (pending.current || missing || deadline !== undefined) return;
    pending.current = true;
    setBusy(true);
    setError('');
    Keyboard.dismiss();
    try {
      const before = await deleteAccount(profile.has_password ? { password } : { id_token: token });
      // STEP 2: The server has already revoked every session.
      setPassword('');
      setToken('');
      await clearSession().catch(() => setError('sessionDeleteFailed'));
      setDeadline(before);
    } catch (cause) {
      // STEP 3: A rejected Google token must be selected again.
      if (cause instanceof SessionEnded) return signedOut();
      if (cause instanceof ApiError && cause.code === AUTH_ERRORS.GOOGLE_INVALID) {
        setToken('');
        setError('deleteGoogleMismatch');
      } else setError(errorKey(cause, 'requestFailed'));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  // STEP 2: Only the dedicated confirmation button can submit the credential.
  if (deadline === undefined) return (
    <AccountDialog title="deleteAccount" hint={AUTH_FEATURES.accountRestoration ? 'deleteHint' : 'deleteWithoutRestore'} confirm="deleteConfirm" busy={busy}
      disabled={missing} submit={submit} close={close} error={error}>
      <Text style={[styles.subtitle, { color: colors.muted }]}>{t('deleteRetention')}</Text>
      {profile.has_password ? (
        <View style={styles.field}>
          <Text style={[styles.label, { color: colors.ink }]}>{t('deletePassword')}</Text>
          <View style={[styles.control, { borderColor: colors.border }]}>
            <AuthInput secureTextEntry autoComplete="current-password" editable={!busy} maxLength={128}
              accessibilityLabel={t('password')} placeholder={t('passwordPlaceholder')} value={password}
              onChangeText={value => { setPassword(value); setError(''); }} />
          </View>
        </View>
      ) : (
        <>
          <Text style={[styles.subtitle, { color: colors.ink }]}>
            {t(!clientId ? 'googleUnavailable' : token ? 'deleteGoogleSelected' : 'deleteGoogle')}
          </Text>
          {!!profile.google_email && <Text style={[styles.subtitle, { color: colors.accent, writingDirection: 'ltr' }]}>
            {profile.google_email}
          </Text>}
          {!!clientId && !token && <GoogleButton clientId={clientId} disabled={busy}
            onToken={value => { setToken(value); setError(''); }} onFailure={() => setError('googleFailed')} />}
        </>
      )}
    </AccountDialog>
  );

  // STEP 3: Closing the receipt always leaves the protected navigation stack.
  return <AccountDialog title="deletedTitle" hint={AUTH_FEATURES.accountRestoration && deadline ? 'deletedHint' : 'restorationUnavailable'} deadline={AUTH_FEATURES.accountRestoration ? deadline : null} error={error}
    confirm="signIn" busy={busy} submit={signedOut} close={signedOut} />;
}

/**
 * Confirm a specific deletion using the original credentials and a new challenge.
 * 1. Keep confirmation separate from the initial login attempt.
 * 2. Enter the authenticated stack only after the session is saved.
 */
export function RestoreAccountDialog({ confirmation, close }: {
  confirmation: Restoration;
  close: (failure?: TranslationKey) => void;
}) {
  // STEP 1: Google registration also restores through the login challenge.
  const { signedIn } = useAuth();
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const verification = useTurnstile(busy ? null : 'login');

  // STEP 2: Discard the confirmation on failure so the next attempt checks the current account state.
  /**
   * Exchange one fresh challenge for the confirmed account.
   * 1. Lock the dialog while the request runs.
   * 2. Sign in or return the failure to the original form.
   */
  async function submit() {
    // STEP 1: The same confirmation cannot be sent twice.
    if (pending.current || !verification.ready) return;
    pending.current = true;
    setBusy(true);
    // STEP 2: The server decides whether the restoration window is still open.
    try {
      signedIn(await restoreAccount(confirmation, verification.consume()));
    } catch (cause) {
      close(errorKey(cause, 'signInFailed'));
    }
  }

  return (
    <AccountDialog title="restoreAccount" hint="restoreHint" deadline={confirmation.restore_before}
      error="" confirm="restoreAccount" busy={busy} disabled={!verification.ready} submit={submit} close={() => close()}>
      {verification.inline}
    </AccountDialog>
  );
}
