import { publicAuth } from '../public-auth';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';

import { useAppearance } from '../hooks/use-appearance';
import { useLanguage } from '../hooks/use-language';
import { TurnstileWidget } from '../components/auth/TurnstileWidget';

type Action = 'register' | 'resend-code' | 'login' | 'forgot-password';
export type WidgetProps = {
  sitekey: string;
  language: 'ar' | 'en';
  theme: 'light' | 'dark';
  action: Action;
  finish: (token?: string, errorCode?: string) => void;
};
const sitekey = publicAuth.TURNSTILE_SITE_KEY?.trim();
const validKey = sitekey && /^[a-zA-Z0-9_-]+$/.test(sitekey) ? sitekey : null;
const tokenLifetime = 270_000;

/**
 * Start an inline challenge while the user fills in the focused form.
 * 1. Discard stale widgets and tokens before starting a new challenge.
 * 2. Scope callbacks to the active visit and expire unused tokens.
 * 3. Consume the token once and keep retries independent of the form draft.
 */
export function useTurnstile(action: Action | null) {
  const { colors, scheme } = useAppearance();
  const { styles, t, language } = useLanguage();
  const [width, setWidth] = useState(0);
  // NOTE: Flexible Turnstile has a minimum width of 300px.
  const scale = width > 0 ? Math.min(1, width / 300) : 1;
  const [widget, setWidget] = useState<{ cycle: number; props: WidgetProps } | null>(null);
  const [ready, setReady] = useState(false);
  const [failure, setFailure] = useState<'verificationRetry' | 'verificationDomainError' | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [cycle, setCycle] = useState(0);
  const result = useRef<{ value: string; deadline: number } | null>(null);
  // STEP 1: Never remount the previous widget with an expired callback.
  const retry = useCallback(() => {
    result.current = null;
    setReady(false);
    setWidget(null);
    setFailure(null);
    setCycle(n => n + 1);
  }, []);

  // STEP 2: Ignore late callbacks after navigation, expiry or a retry.
  useFocusEffect(useCallback(() => {
    if (!action || !validKey) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    setFailure(null);

    const finish = (token?: string, errorCode?: string) => {
      if (!active) return;
      clearTimeout(timer);
      active = false;
      setRetrying(false);
      if (!token || token.length > 2048) {
        setFailure(errorCode === '110200' ? 'verificationDomainError' : 'verificationRetry');
        setWidget(null);
        return;
      }
      result.current = { value: token, deadline: Date.now() + tokenLifetime };
      setReady(true);
      timer = setTimeout(retry, tokenLifetime);
    };
    timer = setTimeout(() => finish(), 90000);
    setWidget({ cycle, props: { sitekey: validKey, action, theme: scheme, language, finish } });
    return () => {
      active = false;
      clearTimeout(timer);
      result.current = null;
      setReady(false);
      setWidget(null);
      setFailure(null);
    };
  }, [action, cycle, retry, scheme, language]));

  // STEP 3: The caller pauses the widget while the submitted request is pending.
  function consume() {
    const token = result.current;
    result.current = null;
    setReady(false);
    if (!token || Date.now() >= token.deadline || widget?.props.action !== action) {
      retry();
      throw new Error('waitForVerification');
    }
    return token.value;
  }

  const inline = !validKey ? (
    <Text role="alert" style={[styles.subtitle, { color: colors.error }]}>{t('verificationKeyMissing')}</Text>
  ) : failure ? (
    <Pressable accessibilityRole="button" onPress={() => { setRetrying(true); retry(); }}
      style={{ minHeight: 48, justifyContent: 'center' }}>
      <Text style={[styles.subtitle, { color: colors.error }]}>{t(failure)}</Text>
    </Pressable>
  ) : (
    <View>
      {action && retrying && (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
          <ActivityIndicator size="small" color={colors.accent} />
          <Text accessibilityLiveRegion="polite" style={[styles.subtitle, { color: colors.muted }]}>
            {t('verificationLoading')}
          </Text>
        </View>
      )}
      <View onLayout={event => setWidth(event.nativeEvent.layout.width)}
        style={{ alignItems: 'center', justifyContent: 'center', height: 65 * scale, marginVertical: -7 }}>
        <View style={{ width: '100%', minWidth: 300, height: 65, justifyContent: 'center', transform: [{ scale }] }}>
          {widget && widget.props.action === action ? <TurnstileWidget key={widget.cycle} {...widget.props} /> : action && !retrying && (
            <Text style={[styles.subtitle, { color: colors.muted }]}>{t('verificationLoading')}</Text>
          )}
        </View>
      </View>
    </View>
  );
  return { inline, ready, consume, retry };
}
