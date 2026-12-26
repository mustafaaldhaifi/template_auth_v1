import { Platform, StyleSheet } from 'react-native';

import { BottomTabInset } from '@/constants/theme';

export const light = {
  canvas: '#EDF6F4', surface: '#FFFFFF', ink: '#132F32', muted: '#526B70',
  border: '#CDDCD9', accent: '#006F62', soft: '#DEF6EE', error: '#B52638',
};
export const dark = {
  canvas: '#0C171A', surface: '#142427', ink: '#F1FAF8', muted: '#ADC2C2',
  border: '#405759', accent: '#75E3C8', soft: '#1D403C', error: '#FF98A3',
};

export const styles = StyleSheet.create({
  resendRow: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', columnGap: 6 },
  resendLink: { fontSize: 15, fontWeight: '700', lineHeight: 24 },
  code: { borderWidth: 1, borderRadius: 14, textAlign: "center", fontSize: 28, letterSpacing: 8, paddingVertical: 14, writingDirection: "ltr" },
  page: { flex: 1 },
  scroll: {
    flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14,
    paddingTop: 20, paddingBottom: 24,
  },
  tabInsets: {
    paddingTop: Platform.OS === 'web' ? 96 : 20, paddingBottom: BottomTabInset + 24,
  },
  card: {
    width: '100%', maxWidth: 490, borderRadius: 26, gap: 17,
    ...Platform.select({ web: { writingDirection: 'ltr' }, default: { direction: 'ltr' } } as const),
    boxShadow: '0 12px 40px rgba(10, 60, 53, 0.08)',
  },
  header: { alignItems: 'center', gap: 5, marginBottom: 6 },
  badge: { width: 62, height: 62, borderRadius: 21, alignItems: 'center', justifyContent: 'center', marginBottom: 7 },
  title: { fontSize: 29, fontWeight: '800', textAlign: 'center' },
  subtitle: { fontSize: 15, lineHeight: 24, textAlign: 'center', writingDirection: 'rtl' },
  names: { flexDirection: 'row-reverse', gap: 12 },
  stacked: { gap: 17 },
  field: { flexGrow: 1, flexShrink: 1, flexBasis: 'auto', minWidth: 0, gap: 7 },
  label: { fontSize: 15, fontWeight: '600', textAlign: 'right' },
  control: { flexDirection: 'row', alignItems: 'center', minHeight: 52, borderWidth: 1, borderRadius: 13 },
  input: { flex: 1, minWidth: 0, textAlign: 'right', fontSize: 16, paddingHorizontal: 13, paddingVertical: 12, outlineWidth: 0 },
  toggle: { width: 46, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  error: { textAlign: 'right', fontSize: 13 },
  button: {
    marginTop: 6, borderRadius: 14, minHeight: 54, padding: 12, gap: 10,
    flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center',
  },
  buttonText: { fontSize: 17, fontWeight: '700' },
});
