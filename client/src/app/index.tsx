import { router } from 'expo-router';
import * as Device from 'expo-device';
import { useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AnimatedIcon } from '@/components/animated-icon';
import { HintRow } from '@/components/hint-row';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { WebBadge } from '@/components/web-badge';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { logout } from '@/services/auth/logout';

function getDevMenuHint() {
  if (Platform.OS === 'web') {
    return <ThemedText type="small">use browser devtools</ThemedText>;
  }
  if (Device.isDevice) {
    return (
      <ThemedText type="small">
        shake device or press <ThemedText type="code">m</ThemedText> in terminal
      </ThemedText>
    );
  }
  const shortcut = Platform.OS === 'android' ? 'cmd+m (or ctrl+m)' : 'cmd+d';
  return (
    <ThemedText type="small">
      press <ThemedText type="code">{shortcut}</ThemedText>
    </ThemedText>
  );
}

export default function HomeScreen() {
  const pending = useRef(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  /**
   * 1. Ignore duplicate logout requests.
   * 2. Navigate after session cleanup or display the failure for retry.
   */
  async function handleLogout() {
    // STEP 1: Lock immediately while React updates the button.
    if (pending.current) return;
    pending.current = true;
    setLoading(true);
    setError('');

    // STEP 2: Stay on Home if logout cannot be confirmed.
    try {
      await logout();
      router.replace('/login');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذّر تسجيل الخروج.');
    } finally {
      pending.current = false;
      setLoading(false);
    }
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ThemedView style={styles.heroSection}>
          <AnimatedIcon />
          <ThemedText type="title" style={styles.title}>
            Welcome to&nbsp;Expo
          </ThemedText>
        </ThemedView>

        <Pressable accessibilityRole="button" onPress={handleLogout} disabled={loading}
          style={({ pressed }) => [styles.logout, { opacity: pressed ? 0.75 : 1 }]}>
          <ThemedText type="smallBold" style={{ color: '#fff' }}>
            {loading ? 'جارٍ تسجيل الخروج…' : 'تسجيل الخروج'}
          </ThemedText>
        </Pressable>
        {!!error && <ThemedText accessibilityRole="alert" type="small">{error}</ThemedText>}

        <ThemedView type="backgroundElement" style={styles.stepContainer}>
          <HintRow
            title="Try editing"
            hint={<ThemedText type="code">src/app/index.tsx</ThemedText>}
          />
          <HintRow title="Dev tools" hint={getDevMenuHint()} />
          <HintRow
            title="Fresh start"
            hint={<ThemedText type="code">npm run reset-project</ThemedText>}
          />
        </ThemedView>

        {Platform.OS === 'web' && <WebBadge />}
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    flexDirection: 'row',
  },
  safeArea: {
    flex: 1,
    paddingHorizontal: Spacing.four,
    alignItems: 'center',
    gap: Spacing.three,
    paddingBottom: BottomTabInset + Spacing.three,
    maxWidth: MaxContentWidth,
  },
  heroSection: {
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
    paddingHorizontal: Spacing.four,
    gap: Spacing.four,
  },
  title: {
    textAlign: 'center',
  },
  logout: { backgroundColor: '#006F62', paddingHorizontal: 28, paddingVertical: 13, borderRadius: 14 },
  stepContainer: {
    gap: Spacing.three,
    alignSelf: 'stretch',
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.four,
    borderRadius: Spacing.four,
  },
});
