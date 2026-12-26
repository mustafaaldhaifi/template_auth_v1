import { Image } from 'expo-image';
import { SymbolView } from 'expo-symbols';
import { Platform, Pressable, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ExternalLink } from '@/components/external-link';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Collapsible } from '@/components/ui/collapsible';
import { WebBadge } from '@/components/web-badge';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useLanguage } from '@/hooks/use-language';
import { useTheme } from '@/hooks/use-theme';

export default function TabTwoScreen() {
  const safeAreaInsets = useSafeAreaInsets();
  const insets = {
    ...safeAreaInsets,
    bottom: safeAreaInsets.bottom + BottomTabInset + Spacing.three,
  };
  const theme = useTheme();
  const { t, rtl } = useLanguage();

  const contentPlatformStyle = Platform.select({
    android: {
      paddingTop: insets.top,
      paddingLeft: insets.left,
      paddingRight: insets.right,
      paddingBottom: insets.bottom,
    },
    web: {
      paddingTop: Spacing.six,
      paddingBottom: Spacing.four,
    },
  });

  return (
    <ScrollView
      style={[styles.scrollView, { backgroundColor: theme.background }]}
      contentInset={insets}
      contentContainerStyle={[styles.contentContainer, contentPlatformStyle, Platform.select({
        web: { writingDirection: rtl ? 'rtl' : 'ltr' }, default: { direction: rtl ? 'rtl' : 'ltr' },
      } as const)]}>
      <ThemedView style={styles.container}>
        <ThemedView style={styles.titleContainer}>
          <ThemedText type="subtitle">{t('استكشاف')}</ThemedText>
          <ThemedText style={styles.centerText} themeColor="textSecondary">
            {t('يحتوي هذا القالب على أمثلة برمجية تساعدك على البدء.')}
          </ThemedText>

          <ExternalLink href="https://docs.expo.dev" asChild>
            <Pressable style={({ pressed }) => pressed && styles.pressed}>
              <ThemedView type="backgroundElement" style={styles.linkButton}>
                <ThemedText type="link">{t('توثيق Expo')}</ThemedText>
                <SymbolView
                  tintColor={theme.text}
                  name={{ ios: 'arrow.up.right.square', android: 'link', web: 'link' }}
                  size={12}
                />
              </ThemedView>
            </Pressable>
          </ExternalLink>
        </ThemedView>

        <ThemedView style={styles.sectionsWrapper}>
          <Collapsible title={t('التوجيه حسب الملفات')}>
            <ThemedText type="small">
              {t('من أمثلة ملفات الشاشات')} <ThemedText type="code">src/app/(tabs)/index.tsx</ThemedText> {t('و')}{' '}
              <ThemedText type="code">src/app/(tabs)/explore.tsx</ThemedText>
            </ThemedText>
            <ThemedText type="small">
              {t('يُضبط التنقل بين التبويبات في')} <ThemedText type="code">src/app/(tabs)/_layout.tsx</ThemedText>.
            </ThemedText>
            <ExternalLink href="https://docs.expo.dev/router/introduction">
              <ThemedText type="linkPrimary">{t('معرفة المزيد')}</ThemedText>
            </ExternalLink>
          </Collapsible>

          <Collapsible title={t('دعم أندرويد وiOS والويب')}>
            <ThemedView type="backgroundElement" style={styles.collapsibleContent}>
              <ThemedText type="small">
                {t('يمكنك تشغيل المشروع على أندرويد وiOS والويب. لفتح نسخة الويب اضغط على')} <ThemedText type="smallBold">w</ThemedText> {t('في نافذة الأوامر التي تشغّل المشروع.')}
              </ThemedText>
              <Image
                source={require('@/assets/images/tutorial-web.png')}
                style={styles.imageTutorial}
              />
            </ThemedView>
          </Collapsible>

          <Collapsible title={t('الصور')}>
            <ThemedText type="small">
              {t('لدعم كثافات الشاشة المختلفة، أضف إلى أسماء الصور الثابتة اللاحقتين')} <ThemedText type="code">@2x</ThemedText> {t('و')}{' '}
              <ThemedText type="code">@3x</ThemedText>.
            </ThemedText>
            <Image source={require('@/assets/images/react-logo.png')} style={styles.imageReact} />
            <ExternalLink href="https://reactnative.dev/docs/images">
              <ThemedText type="linkPrimary">{t('معرفة المزيد')}</ThemedText>
            </ExternalLink>
          </Collapsible>

          <Collapsible title={t('المظهر الفاتح والداكن')}>
            <ThemedText type="small">
              {t('يدعم القالب المظهرين الفاتح والداكن. يمكنك استخدام')}{' '}
              <ThemedText type="code">useColorScheme()</ThemedText> {t('لمعرفة مظهر النظام وضبط ألوان الواجهة.')}
            </ThemedText>
            <ExternalLink href="https://docs.expo.dev/develop/user-interface/color-themes/">
              <ThemedText type="linkPrimary">{t('معرفة المزيد')}</ThemedText>
            </ExternalLink>
          </Collapsible>

          <Collapsible title={t('الحركات الانتقالية')}>
            <ThemedText type="small">
              {t('يستخدم المكوّن')}{' '}
              <ThemedText type="code">src/components/ui/collapsible.tsx</ThemedText> {t('مكتبة')} <ThemedText type="code">react-native-reanimated</ThemedText> {t('لتحريك فتح هذا القسم.')}
            </ThemedText>
          </Collapsible>
        </ThemedView>
        {Platform.OS === 'web' && <WebBadge />}
      </ThemedView>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollView: {
    flex: 1,
  },
  contentContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
  },
  container: {
    maxWidth: MaxContentWidth,
    flexGrow: 1,
  },
  titleContainer: {
    gap: Spacing.three,
    alignItems: 'center',
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.six,
  },
  centerText: {
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.7,
  },
  linkButton: {
    flexDirection: 'row',
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
    borderRadius: Spacing.five,
    justifyContent: 'center',
    gap: Spacing.one,
    alignItems: 'center',
  },
  sectionsWrapper: {
    gap: Spacing.five,
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.three,
  },
  collapsibleContent: {
    alignItems: 'center',
  },
  imageTutorial: {
    width: '100%',
    aspectRatio: 296 / 171,
    borderRadius: Spacing.three,
    marginTop: Spacing.two,
  },
  imageReact: {
    width: 100,
    height: 100,
    alignSelf: 'center',
  },
});
