import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, useColorScheme, View } from 'react-native';

import { dark, light, styles } from '@/components/auth/registration-styles';
import { TurnstileWidget } from '@/components/auth/TurnstileWidget';

type Action = 'register' | 'resend-code' | 'login';
export type WidgetProps = { sitekey: string; action: Action; finish: (token?: string) => void };
const sitekey = process.env.EXPO_PUBLIC_TURNSTILE_SITE_KEY?.trim();

/**
 * Request a fresh token on demand.
 * 1. Cancel outstanding work on unmount.
 * 2. Allow one challenge and settle it exactly once.
 * 3. Present the platform widget in a cancellable dialog.
 */
export function useTurnstile() {
  const colors = useColorScheme() === 'dark' ? dark : light;
  const [widget, setWidget] = useState<WidgetProps | null>(null);
  const cancel = useRef<(() => void) | null>(null);
  // STEP 1: Prevent late widget callbacks from submitting abandoned forms.
  useEffect(() => () => cancel.current?.(), []);

  // STEP 2: Only validated site keys and fixed action names enter the native HTML.
  function challenge(action: Action) {
    if (!sitekey || !/^[a-zA-Z0-9_-]+$/.test(sitekey)) throw new Error('مفتاح التحقق غير مضبوط.');
    if (cancel.current) throw new Error('التحقق جارٍ بالفعل.');
    return new Promise<string>((resolve, reject) => {
      const finish = (token?: string, cancelled = false) => {
        if (cancel.current !== abort) return;
        cancel.current = null;
        clearTimeout(timer);
        setWidget(null);
        if (token && token.length <= 2048) resolve(token);
        else reject(new Error(cancelled ? 'أُلغِي التحقق.' : 'تعذّر التحقق. حاول مجددًا.'));
      };
      const abort = () => finish(undefined, true);
      const timer = setTimeout(() => finish(), 120000);
      cancel.current = abort;
      setWidget({ sitekey, action, finish });
    });
  }

  // STEP 3: Unmount on every result so a consumed token cannot be reused.
  const dialog = widget && (
    <Modal transparent animationType="fade" onRequestClose={() => cancel.current?.()}>
      <View style={local.backdrop}>
        <View style={[local.panel, { backgroundColor: colors.surface }]}>
          <Text accessibilityRole="header" style={[styles.buttonText, { color: colors.ink }]}>التحقق الأمني</Text>
          <View style={local.widget}>
            <ActivityIndicator style={StyleSheet.absoluteFill} color={colors.accent} />
            <TurnstileWidget {...widget} />
          </View>
          <Pressable accessibilityRole="button" onPress={() => cancel.current?.()} style={local.cancel}>
            <Text style={[styles.buttonText, { color: colors.accent }]}>إلغاء</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
  return { challenge, dialog };
}

const local = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center' },
  panel: { padding: 18, alignItems: 'center', borderRadius: 20, gap: 14 },
  widget: { width: 160, height: 150 },
  cancel: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 24 },
});
