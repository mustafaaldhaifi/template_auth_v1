import Constants from 'expo-constants';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppearancePicker } from '@/components/appearance-picker';
import { styles } from '@/components/auth/registration-styles';
import { appearanceLabels, useAppearance } from '@/hooks/use-appearance';

const sections = [
  { title: 'الحساب', items: [
    { label: 'الملف الشخصي', href: '/profile', icon: { ios: 'person', android: 'person', web: 'person' } },
    { label: 'إدارة الجلسات', href: '/sessions', icon: { ios: 'laptopcomputer.and.iphone', android: 'devices', web: 'devices' } },
  ] },
  { title: 'التفضيلات', items: [
    { label: 'الإشعارات', href: null, icon: { ios: 'bell', android: 'notifications', web: 'notifications' } },
    { label: 'المظهر', href: null, picker: true, icon: { ios: 'circle.lefthalf.filled', android: 'contrast', web: 'contrast' } },
    { label: 'اللغة', href: null, icon: { ios: 'globe', android: 'language', web: 'language' } },
  ] },
  { title: 'حول التطبيق', items: [
    { label: 'سياسة الخصوصية', href: null, icon: { ios: 'lock.shield', android: 'shield', web: 'shield' } },
    { label: 'شروط الاستخدام', href: null, icon: { ios: 'doc.text', android: 'description', web: 'description' } },
    { label: 'الإصدار', href: null, value: Constants.expoConfig?.version ?? 'غير متاح',
      icon: { ios: 'info.circle', android: 'info', web: 'info' } },
  ] },
] as const;

export default function SettingsScreen() {
  const { colors, preference, saveFailed } = useAppearance();
  const [showPicker, setShowPicker] = useState(false);

  return (
    <SafeAreaView style={[styles.page, { backgroundColor: colors.canvas }]} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={local.content}>
          <Text accessibilityRole="header" style={[styles.title, local.title, { color: colors.ink }]}>الإعدادات</Text>
          {sections.map(section => (
            <View key={section.title} style={local.section}>
              <Text style={[styles.label, { color: colors.muted }]}>{section.title}</Text>
              <View style={[styles.card, local.group, { backgroundColor: colors.surface }]}>
                {section.items.map(({ label, icon, href, ...meta }, index) => (
                  <Pressable key={label} accessibilityRole={href ? 'link' : 'value' in meta ? 'text' : 'button'}
                    disabled={!href && !('picker' in meta)}
                    onPress={href ? () => router.push(href) : 'picker' in meta ? () => setShowPicker(true) : undefined}
                    style={({ pressed }) => [local.row, {
                      borderTopWidth: index ? StyleSheet.hairlineWidth : 0, borderColor: colors.border,
                      backgroundColor: pressed ? colors.soft : colors.surface,
                    }]}>
                    <View style={[local.icon, { backgroundColor: colors.soft }]}>
                      <SymbolView name={icon} size={23} tintColor={colors.accent} />
                    </View>
                    <Text style={[local.label, { color: href || 'picker' in meta ? colors.ink : colors.muted }]}>{label}</Text>
                    {'picker' in meta && (
                      <Text style={[styles.label, { color: colors.accent }]}>{appearanceLabels[preference]}</Text>
                    )}
                    {href || 'picker' in meta ? (
                      <SymbolView name={{ ios: 'chevron.left', android: 'chevron_left', web: 'chevron_left' }}
                        size={21} tintColor={colors.muted} />
                    ) : (
                      <Text style={[local.badge, { color: colors.muted, backgroundColor: colors.canvas }]}>
                        {'value' in meta ? meta.value : 'قريبًا'}
                      </Text>
                    )}
                  </Pressable>
                ))}
              </View>
              {saveFailed && section.items.some(item => 'picker' in item) && (
                <Text accessibilityRole="alert" style={[styles.error, { color: colors.error }]}>
                  تم تطبيق المظهر، لكن تعذّر حفظه على هذا الجهاز.
                </Text>
              )}
            </View>
          ))}
        </View>
      </ScrollView>
      {showPicker && <AppearancePicker onClose={() => setShowPicker(false)} />}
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
  badge: { fontSize: 13, fontWeight: '600', paddingHorizontal: 11, paddingVertical: 5, borderRadius: 12 },
});
