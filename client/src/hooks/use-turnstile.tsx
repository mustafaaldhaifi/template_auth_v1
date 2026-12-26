import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { useAppearance } from '@/hooks/use-appearance';
import { useLanguage } from '@/hooks/use-language';
import { TurnstileWidget } from '@/components/auth/TurnstileWidget';

type Action = 'register' | 'resend-code' | 'login' | 'forgot-password';
export type WidgetProps = {
  sitekey: string;
  language: 'ar' | 'en';
  theme: 'light' | 'dark';
  action: Action;
  finish: (token?: string) => void;
};
const sitekey = process.env.EXPO_PUBLIC_TURNSTILE_SITE_KEY?.trim();
const validKey = sitekey && /^[a-zA-Z0-9_-]+$/.test(sitekey) ? sitekey : null;
const tokenLifetime = 270_000;

/**
 * Start an inline challenge while the user fills in the focused form.
 * 1. Scope each challenge to the active action, visit, language and theme.
 * 2. Expire unused tokens and provide a retry if the challenge stalls.
 * 3. Consume the token once and keep retries independent of the form draft.
 */
export function useTurnstile(action: Action | null) {
  const { colors, scheme } = useAppearance();
  const { styles, t, language } = useLanguage();
  const [width, setWidth] = useState(0);
  // NOTE: Flexible Turnstile has a minimum width of 300px.
  const scale = width > 0 ? Math.min(1, width / 300) : 1;
  const [widget, setWidget] = useState<WidgetProps | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [cycle, setCycle] = useState(0);
  const result = useRef<{ value: string; deadline: number } | null>(null);
  const retry = useCallback(() => setCycle(n => n + 1), []);

  // STEP 1: Keep callback identity stable across keystrokes and countdown updates.
  useFocusEffect(useCallback(() => {
    if (!action || !validKey) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    setFailed(false);

    // STEP 2: Renew before the five-minute limit, including after a suspended tab resumes.
    const finish = (token?: string) => {
      if (!active) return;
      clearTimeout(timer);
      active = false;
      if (!token || token.length > 2048) {
        setFailed(true);
        setWidget(null);
        return;
      }
      result.current = { value: token, deadline: Date.now() + tokenLifetime };
      setReady(true);
      timer = setTimeout(retry, tokenLifetime);
    };
    timer = setTimeout(() => finish(), 90000);
    setWidget({ sitekey: validKey, action, theme: scheme, language, finish });
    return () => {
      active = false;
      clearTimeout(timer);
      result.current = null;
      setReady(false);
      setWidget(null);
      setFailed(false);
    };
  }, [action, cycle, retry, scheme, language]));

  // STEP 3: The caller pauses the widget while the submitted request is pending.
  function consume() {
    const token = result.current;
    result.current = null;
    setReady(false);
    if (!token || Date.now() >= token.deadline || widget?.action !== action) {
      retry();
      throw new Error('انتظر اكتمال التحقق ثم حاول مجددًا.');
    }
    return token.value;
  }

  const inline = !validKey ? (
    <Text role="alert" style={[styles.subtitle, { color: colors.error }]}>{t('مفتاح التحقق غير مضبوط.')}</Text>
  ) : failed ? (
    <Pressable accessibilityRole="button" onPress={retry} style={{ paddingVertical: 10 }}>
      <Text style={[styles.subtitle, { color: colors.error }]}>{t('تعذّر التحقق. اضغط لإعادة المحاولة')}</Text>
    </Pressable>
  ) : (
    <View onLayout={event => setWidth(event.nativeEvent.layout.width)}
      style={{ alignItems: 'center', justifyContent: 'center', height: 65 * scale, marginVertical: -7 }}>
      <View style={{ width: '100%', minWidth: 300, height: 65, justifyContent: 'center', transform: [{ scale }] }}>
        {widget && widget.action === action ? <TurnstileWidget key={cycle} {...widget} /> : action && (
          <Text style={[styles.subtitle, { color: colors.muted }]}>{t('جارٍ تحميل التحقق…')}</Text>
        )}
      </View>
    </View>
  );
  return { inline, ready, consume };
}
