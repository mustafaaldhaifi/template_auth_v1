import { Tabs } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Platform, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useLanguage } from '@/hooks/use-language';
import { useAppearance } from '@/hooks/use-appearance';

export default function AppTabs() {
  const { colors } = useAppearance();
  const { t, rtl } = useLanguage();
  const direction = rtl ? 'rtl' : 'ltr';
  const { bottom, left, right } = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const web = Platform.OS === 'web';

  return (
    <Tabs screenOptions={{
      headerShown: false,
      tabBarPosition: web ? 'top' : 'bottom',
      tabBarLabelPosition: 'beside-icon',
      tabBarActiveTintColor: colors.accent,
      tabBarInactiveTintColor: colors.muted,
      tabBarActiveBackgroundColor: colors.soft,
      tabBarLabelStyle: { fontSize: 15, fontWeight: '700' },
      tabBarItemStyle: { borderRadius: 16, overflow: 'hidden', marginHorizontal: 3 },
      tabBarStyle: {
        ...Platform.select({ web: { writingDirection: direction }, default: { direction } } as const),
        height: 68 + (web ? 0 : bottom),
        paddingTop: 10, paddingBottom: 10 + (web ? 0 : bottom),
        paddingHorizontal: Math.max(10, left, right, (width - 490) / 2),
        borderColor: colors.border, backgroundColor: colors.surface,
      },
    }}>
      <Tabs.Screen name="index" options={{
        title: t('الرئيسية'),
        tabBarIcon: ({ color, focused }) => (
          <SymbolView name={{ ios: focused ? 'house.fill' : 'house', android: 'home', web: 'home' }}
            size={23} tintColor={color} />
        ),
      }} />
      <Tabs.Screen name="settings" options={{
        title: t('الإعدادات'),
        tabBarIcon: ({ color }) => (
          <SymbolView name={{ ios: 'gearshape', android: 'settings', web: 'settings' }}
            size={23} tintColor={color} />
        ),
      }} />
      <Tabs.Screen name="explore" options={{ href: null }} />
    </Tabs>
  );
}
