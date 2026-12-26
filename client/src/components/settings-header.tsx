import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { useAppearance } from '@/hooks/use-appearance';
import { styles } from '@/components/auth/registration-styles';

export function SettingsHeader({ title }: { title: string }) {
  const { colors } = useAppearance();

  return (
    <View style={[local.header, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
      <View style={local.row}>
        <Pressable accessibilityRole="button" accessibilityLabel="العودة إلى الإعدادات"
          onPress={() => router.canGoBack() ? router.back() : router.replace('/settings')}
          style={({ pressed }) => [local.back, { backgroundColor: colors.soft, opacity: pressed ? 0.7 : 1 }]}>
          <SymbolView name={{ ios: 'arrow.right', android: 'arrow_forward', web: 'arrow_forward' }}
            size={23} tintColor={colors.accent} />
        </Pressable>
        <Text accessibilityRole="header" style={[styles.title, local.title, { color: colors.ink }]}>
          {title}
        </Text>
      </View>
    </View>
  );
}

const local = StyleSheet.create({
  header: {
    flexShrink: 0, alignItems: 'center', paddingHorizontal: 14, paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  row: {
    width: '100%', maxWidth: 490, flexDirection: 'row-reverse', alignItems: 'center', gap: 12,
    ...Platform.select({ web: { writingDirection: 'ltr' }, default: { direction: 'ltr' } } as const),
  },
  back: { width: 44, height: 44, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'right', fontSize: 24 },
});
