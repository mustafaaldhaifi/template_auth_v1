import { SessionEnded, useAppearance, useAuth, useLanguage } from '@mustafaaldhaifi/auth-ui';
import { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getProducts, type Product } from '../services/products';

/**
 * Show the catalog inside the member-only home screen.
 * 1. Prepare localized labels and request state.
 * 2. Load on mount and refresh, ignoring obsolete requests.
 * 3. Show progress, retry, empty state or products alongside settings.
 */
export default function HomeScreen() {
  // STEP 1: The layout mounts this screen only after session restoration.
  const { firstName, signedOut } = useAuth();
  const { colors } = useAppearance();
  const { styles, t, language } = useLanguage();
  const ar = language === 'ar';
  const [products, setProducts] = useState<Product[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [revision, setRevision] = useState(0);
  const refresh = () => {
    setStatus('loading');
    setRevision(value => value + 1);
  };

  // STEP 2: Only a rejected session should remove member screens.
  useEffect(() => {
    let active = true;
    getProducts().then(rows => {
      if (!active) return;
      setProducts(rows);
      setStatus('ready');
    }).catch(error => {
      if (!active) return;
      if (error instanceof SessionEnded) signedOut();
      else setStatus('error');
    });
    return () => { active = false; };
  }, [revision, signedOut]);

  // STEP 3: Keep settings available even if the catalog is unavailable.
  return (
    <SafeAreaView style={[styles.page, { backgroundColor: colors.canvas }]}>
      <ScrollView contentContainerStyle={styles.scroll} refreshControl={
        <RefreshControl refreshing={revision > 0 && status === 'loading'} onRefresh={refresh}
          tintColor={colors.accent} colors={[colors.accent]} />
      }>
        <View style={[styles.card, { backgroundColor: colors.surface, padding: 28 }]}>
          <View style={styles.header}>
            <View style={[styles.badge, { backgroundColor: colors.soft }]}>
              <SymbolView name={{ ios: 'house.fill', android: 'home', web: 'home' }} size={32} tintColor={colors.accent} />
            </View>
            <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>
              {firstName ? [t('welcome'), firstName].join(' ') : t('home')}
            </Text>
            <Text style={[styles.subtitle, { color: colors.muted }]}>{t('homeDescription')}</Text>
          </View>
          <View style={{ gap: 12 }}>
            <Text accessibilityRole="header" style={{ color: colors.ink, fontSize: 20, fontWeight: '600', textAlign: ar ? 'right' : 'left' }}>
              {ar ? 'المنتجات' : 'Products'}
            </Text>
            {status === 'loading' && <ActivityIndicator color={colors.accent} accessibilityLabel={ar ? 'جارٍ تحميل المنتجات' : 'Loading products'} />}
            {status === 'error' && (
              <Text accessibilityRole="alert" style={[styles.subtitle, { color: colors.muted }]}>
                {ar ? 'تعذّر تحميل المنتجات' : 'Could not load products'}
              </Text>
            )}
            {status === 'ready' && !products.length && (
              <Text style={[styles.subtitle, { color: colors.muted }]}>{ar ? 'لا توجد منتجات حالياً' : 'No products yet'}</Text>
            )}
            {products.map(product => (
              <View key={product.id} style={{ flexDirection: ar ? 'row-reverse' : 'row', gap: 12, paddingVertical: 12,
                borderBottomWidth: 1, borderBottomColor: colors.soft }}>
                <Text style={{ color: colors.accent }}>{product.id}</Text>
                <Text style={{ color: colors.ink, flex: 1, textAlign: ar ? 'right' : 'left' }}>{product.name}</Text>
              </View>
            ))}
            <Pressable accessibilityRole="button" disabled={status === 'loading'} onPress={refresh} style={{ paddingVertical: 12 }}>
              <Text style={{ color: colors.accent, textAlign: 'center' }}>
                {status === 'error' ? t('retry') : ar ? 'تحديث المنتجات' : 'Refresh products'}
              </Text>
            </Pressable>
          </View>
          <Pressable accessibilityRole="link" onPress={() => router.push('/settings')}
            style={[styles.button, { backgroundColor: colors.accent }]}>
            <Text style={[styles.buttonText, { color: colors.surface }]}>{t('openSettings')}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
