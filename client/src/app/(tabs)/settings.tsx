import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Pressable, ScrollView, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { dark, light, styles } from '@/components/auth/registration-styles';

const sections = [
  { title: 'الحساب', items: [
    { label: 'الملف الشخصي', href: '/profile', icon: { ios: 'person', android: 'person', web: 'person' } },
    { label: 'إدارة الجلسات', href: '/sessions', icon: { ios: 'laptopcomputer.and.iphone', android: 'devices', web: 'devices' } },
  ] },
  { title: 'التفضيلات', items: [
    { label: 'المظهر', href: null, icon: { ios: 'circle.lefthalf.filled', android: 'contrast', web: 'contrast' } },
    { label: 'اللغة', href: null, icon: { ios: 'globe', android: 'language', web: 'language' } },
  ] },
] as const;

export default function SettingsScreen() {
  const colors = useColorScheme() === 'dark' ? dark : light;

  return (
    <SafeAreaView style={[styles.page, { backgroundColor: colors.canvas }]} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={local.content}>
          <Text accessibilityRole="header" style={[styles.title, local.title, { color: colors.ink }]}>الإعدادات</Text>
          {sections.map(section => (
            <View key={section.title} style={local.section}>
              <Text style={[styles.label, { color: colors.muted }]}>{section.title}</Text>
              <View style={[styles.card, local.group, { backgroundColor: colors.surface }]}>
                {section.items.map(({ label, icon, href }, index) => (
                  <Pressable key={label} accessibilityRole={href ? 'link' : 'button'}
                    disabled={!href} onPress={href ? () => router.push(href) : undefined}
                    style={({ pressed }) => [local.row, {
                      borderTopWidth: index ? StyleSheet.hairlineWidth : 0, borderColor: colors.border,
                      backgroundColor: pressed ? colors.soft : colors.surface,
                    }]}>
                    <View style={[local.icon, { backgroundColor: colors.soft }]}>
                      <SymbolView name={icon} size={23} tintColor={colors.accent} />
                    </View>
                    <Text style={[local.label, { color: href ? colors.ink : colors.muted }]}>{label}</Text>
                    {href ? (
                      <SymbolView name={{ ios: 'chevron.left', android: 'chevron_left', web: 'chevron_left' }}
                        size={21} tintColor={colors.muted} />
                    ) : <Text style={[local.soon, { color: colors.muted, backgroundColor: colors.canvas }]}>قريبًا</Text>}
                  </Pressable>
                ))}
              </View>
            </View>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const local = StyleSheet.create({
  content: { width: '100%', maxWidth: 490, gap: 22 },
  title: { textAlign: 'right' },
  section: { gap: 9 },
  group: { gap: 0, borderRadius: 20, overflow: 'hidden' },
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: 14, minHeight: 76, padding: 16 },
  icon: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 14 },
  label: { flex: 1, textAlign: 'right', fontSize: 17, fontWeight: '600' },
  soon: { fontSize: 13, fontWeight: '600', paddingHorizontal: 11, paddingVertical: 5, borderRadius: 12 },
});
