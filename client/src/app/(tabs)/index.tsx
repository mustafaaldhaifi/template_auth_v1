import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAppearance } from '@/hooks/use-appearance';
import { styles } from '@/components/auth/registration-styles';
import { useAccountProfile } from '@/hooks/use-account-profile';

export default function HomeScreen() {
  const { colors } = useAppearance();
  const { profile, error, retry } = useAccountProfile(true);

  return (
    <SafeAreaView style={[styles.page, { backgroundColor: colors.canvas }]} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={[styles.card, { backgroundColor: colors.surface, padding: 28 }]}>
          <View style={styles.header}>
            <View style={[styles.badge, { backgroundColor: colors.soft }]}>
              <SymbolView name={{ ios: 'house.fill', android: 'home', web: 'home' }}
                size={32} tintColor={colors.accent} />
            </View>
            {profile ? (
              <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>
                أهلًا، {profile.first_name}
              </Text>
            ) : error ? (
              <Text accessibilityRole="alert" style={[styles.subtitle, { color: colors.error }]}>{error}</Text>
            ) : <ActivityIndicator color={colors.accent} accessibilityLabel="جارٍ التحميل" />}
            {profile && <Text style={[styles.subtitle, { color: colors.muted }]}>
              يمكنك إدارة ملفك الشخصي وجلساتك من الإعدادات.
            </Text>}
          </View>
          {!!(profile || error) && (
            <Pressable accessibilityRole={error ? 'button' : 'link'}
              onPress={error ? retry : () => router.navigate('/settings')}
              style={({ pressed }) => [styles.button, { backgroundColor: colors.accent, opacity: pressed ? 0.8 : 1 }]}>
              <Text style={[styles.buttonText, { color: colors.surface }]}>
                {error ? 'إعادة المحاولة' : 'فتح الإعدادات'}
              </Text>
            </Pressable>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
