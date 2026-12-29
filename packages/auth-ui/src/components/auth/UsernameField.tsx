import { normalizeUsername } from '@mustafaaldhaifi/auth-config';
import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import type { TranslationKey } from '../../constants/en';
import { useAppearance } from '../../hooks/use-appearance';
import { useAuth } from '../../hooks/use-auth';
import { errorKey, useLanguage } from '../../hooks/use-language';
import { useAuthFeatures } from '../../provider';
import { SessionEnded, setUsername, type Profile } from '../../services/auth';
import { AuthInput } from './AuthInput';

export function UsernameField({ profile, onSaved }: { profile: Profile; onSaved: () => void }) {
  const { AUTH_FEATURES } = useAuthFeatures();
  const { styles, t, language } = useLanguage();
  const { colors } = useAppearance();
  const { signedOut } = useAuth();
  const [draft, setDraft] = useState(profile.username ?? '');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<TranslationKey>();
  const pending = useRef(false);
  const after = profile.username_change_after ? new Date(profile.username_change_after) : null;
  const [now, setNow] = useState(() => Date.now());
  const remaining = (after?.getTime() ?? 0) - now;
  const waiting = remaining > 0;
  useEffect(() => {
    if (remaining <= 0) return;
    // NOTE: A full 30-day delay exceeds the maximum timer interval.
    const timer = setTimeout(() => setNow(Date.now()), Math.min(remaining, 86400000));
    return () => clearTimeout(timer);
  }, [remaining]);

  /**
   * Save a handle using the signed-in session.
   * 1. Validate locally and prevent duplicate submissions.
   * 2. Refresh the profile on success or show the server's rejection.
   */
  async function save() {
    // STEP 1: The server independently enforces ownership, uniqueness and cooldown.
    if (pending.current) return;
    const username = normalizeUsername(draft);
    if (!username) return setError('invalidUsername');
    if (username === profile.username) return setEditing(false);
    pending.current = true;
    setBusy(true);
    try {
      // STEP 2: Never display a saved value before the server confirms the update.
      await setUsername(username);
      setEditing(false);
      onSaved();
    } catch (cause) {
      if (cause instanceof SessionEnded) signedOut();
      else setError(errorKey(cause, 'requestFailed'));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <View style={[styles.card, { padding: 18, backgroundColor: colors.surface }]}>
      <Text style={[styles.label, { color: colors.ink }]}>{t('username')}</Text>
      {editing ? <>
        <View style={[styles.control, { borderColor: error ? colors.error : colors.border }]}>
          <AuthInput accessibilityLabel={t('username')} value={draft} editable={!busy} maxLength={30}
            autoCapitalize="none" autoCorrect={false} autoComplete="username" placeholder={t('usernameHint')}
            onChangeText={text => { setDraft(text); setError(undefined); }} onSubmitEditing={save} />
        </View>
        {error && <Text accessibilityRole="alert" style={[styles.error, { color: colors.error }]}>{t(error)}</Text>}
        <View style={[styles.row, { justifyContent: 'space-between' }]}>
          <Pressable accessibilityRole="button" disabled={busy} onPress={save}>
            <Text style={[styles.resendLink, { color: colors.accent }]}>{t('usernameSave')}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => setEditing(false)}>
            <Text style={[styles.resendLink, { color: colors.muted }]}>{t('cancel')}</Text>
          </Pressable>
        </View>
      </> : <>
        {profile.username && <Text selectable style={[styles.align, { color: colors.ink, writingDirection: 'ltr' }]}>
          {'@' + profile.username}
        </Text>}
        {(!profile.username || AUTH_FEATURES.usernameChange) && (
          waiting && after ? <Text style={[styles.align, { color: colors.muted }]}>
            {t('usernameAfter') + ' ' + after.toLocaleString(language)}
          </Text> :
            <Pressable accessibilityRole="button" onPress={() => {
              setDraft(profile.username ?? ''); setError(undefined); setEditing(true);
            }}>
              <Text style={[styles.label, { color: colors.accent }]}>{t(profile.username ? 'usernameEdit' : 'profileAdd')}</Text>
            </Pressable>
        )}
      </>}
      {profile.has_password === false && <Text style={[styles.align, { color: colors.muted }]}>{t('usernameNoPassword')}</Text>}
    </View>
  );
}
