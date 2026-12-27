import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAppearance } from '@/hooks/use-appearance';
import { useLanguage } from '@/hooks/use-language';
import { useAuth } from '@/hooks/use-auth';

export default function HomeScreen() {
  const { colors } = useAppearance();
  const { styles, t } = useLanguage();
  const { firstName } = useAuth();

  return (
    <SafeAreaView style={[styles.page, { backgroundColor: colors.canvas }]} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={[styles.card, { backgroundColor: colors.surface, padding: 28 }]}>
          <View style={styles.header}>
            <View style={[styles.badge, { backgroundColor: colors.soft }]}>
              <SymbolView name={{ ios: 'house.fill', android: 'home', web: 'home' }}
                size={32} tintColor={colors.accent} />
            </View>
            <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>
              {firstName ? [t('welcome'), firstName].join(' ') : t('home')}
            </Text>
            <Text style={[styles.subtitle, { color: colors.muted }]}>{t('homeDescription')}</Text>
          </View>
          <Pressable accessibilityRole="link" onPress={() => router.navigate('/settings')}
            style={({ pressed }) => [styles.button, { backgroundColor: colors.accent, opacity: pressed ? 0.8 : 1 }]}>
            <Text style={[styles.buttonText, { color: colors.surface }]}>{t('openSettings')}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
