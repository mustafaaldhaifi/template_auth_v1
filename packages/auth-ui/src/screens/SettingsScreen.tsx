import { VersionFooter } from '../version';
import { useAuthFeatures } from '../provider';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PreferencePicker, type Picker } from '../components/preference-picker';
import { languageLabels, useLanguage } from '../hooks/use-language';
import { appearanceLabels, useAppearance } from '../hooks/use-appearance';

const sections = [
  { title: 'account', items: [
    { label: 'profile', href: '/profile', icon: { ios: 'person', android: 'person', web: 'person' } },
    { label: 'manageSessions', href: '/sessions', icon: { ios: 'laptopcomputer.and.iphone', android: 'devices', web: 'devices' } },
  ] },
  { title: 'preferences', items: [
    { label: 'notifications', href: null, icon: { ios: 'bell', android: 'notifications', web: 'notifications' } },
    { label: 'appearance', href: null, picker: 'appearance', icon: { ios: 'circle.lefthalf.filled', android: 'contrast', web: 'contrast' } },
    { label: 'language', href: null, picker: 'language', icon: { ios: 'globe', android: 'language', web: 'language' } },
  ] },
  { title: 'aboutApp', items: [
    { label: 'privacyPolicy', href: null, icon: { ios: 'lock.shield', android: 'shield', web: 'shield' } },
    { label: 'termsOfUse', href: null, icon: { ios: 'doc.text', android: 'description', web: 'description' } },
    { label: 'version', href: null, value: Constants.expoConfig?.version,
      icon: { ios: 'info.circle', android: 'info', web: 'info' } },
  ] },
] as const;

export default function SettingsScreen() {
  const { AUTH_FEATURES } = useAuthFeatures();
  const { colors, preference, saveFailed } = useAppearance();
  const { styles, t, rtl, preference: language, saveFailed: languageFailed } = useLanguage();
  const [picker, setPicker] = useState<Picker | null>(null);
  const values = { appearance: t(appearanceLabels[preference]), language: t(languageLabels[language]) };

  return (
    <SafeAreaView style={[styles.page, { backgroundColor: colors.canvas }]} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={local.content}>
          <Text accessibilityRole="header" style={[styles.title, styles.align, { color: colors.ink }]}>{t('settings')}</Text>
          {sections.map(section => (
            <View key={section.title} style={local.section}>
              <Text style={[styles.label, { color: colors.muted }]}>{t(section.title)}</Text>
              <View style={[styles.card, local.group, { backgroundColor: colors.surface }]}>
                {section.items.filter(item => item.label !== 'manageSessions' || AUTH_FEATURES.sessionManagement).map(({ label, icon, href, ...meta }, index) => (
                  <Pressable key={label} accessibilityRole={href ? 'link' : 'value' in meta ? 'text' : 'button'}
                    disabled={!href && !('picker' in meta)}
                    onPress={href ? () => router.push(href) : 'picker' in meta ? () => setPicker(meta.picker) : undefined}
                    style={({ pressed }) => [local.row, styles.row, {
                      borderTopWidth: index ? StyleSheet.hairlineWidth : 0, borderColor: colors.border,
                      backgroundColor: pressed ? colors.soft : colors.surface,
                    }]}>
                    <View style={[local.icon, { backgroundColor: colors.soft }]}>
                      <SymbolView name={icon} size={23} tintColor={colors.accent} />
                    </View>
                    <Text style={[local.label, styles.align, { color: href || 'picker' in meta ? colors.ink : colors.muted }]}>{t(label)}</Text>
                    {'picker' in meta && (
                      <Text style={[styles.label, { color: colors.accent }]}>{values[meta.picker]}</Text>
                    )}
                    {href || 'picker' in meta ? (
                      <SymbolView name={rtl
                        ? { ios: 'chevron.left', android: 'chevron_left', web: 'chevron_left' }
                        : { ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }}
                        size={21} tintColor={colors.muted} />
                    ) : (
                      <Text style={[local.badge, { color: colors.muted, backgroundColor: colors.canvas }]}>
                        {'value' in meta ? (meta.value ?? t('unavailable')) : t('comingSoon')}
                      </Text>
                    )}
                  </Pressable>
                ))}
              </View>
              {(saveFailed || languageFailed) && section.items.some(item => 'picker' in item) && (
                <Text accessibilityRole="alert" style={[styles.error, { color: colors.error }]}>
                  {languageFailed ? t('languageSaveFailed')
                    : t('appearanceSaveFailed')}
                </Text>
              )}
            </View>
          ))}
        </View>
        <VersionFooter />
      </ScrollView>
      {picker && <PreferencePicker kind={picker} onClose={() => setPicker(null)} />}
    </SafeAreaView>
  );
}

const local = StyleSheet.create({
  content: { width: '100%', maxWidth: 490, gap: 22 },
  section: { gap: 9 },
  group: { gap: 0, borderRadius: 20, overflow: 'hidden' },
  row: { alignItems: 'center', gap: 10, minHeight: 76, padding: 14 },
  icon: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 14 },
  label: { flex: 1, fontSize: 16, fontWeight: '600' },
  badge: { fontSize: 13, fontWeight: '600', paddingHorizontal: 11, paddingVertical: 5, borderRadius: 12 },
});
