import { Platform, StyleSheet } from 'react-native';

export const light = {
  canvas: '#EDF6F4', surface: '#FFFFFF', ink: '#132F32', muted: '#526B70',
  border: '#CDDCD9', accent: '#006F62', soft: '#DEF6EE', error: '#B52638',
};
export const dark = {
  canvas: '#0C171A', surface: '#142427', ink: '#F1FAF8', muted: '#ADC2C2',
  border: '#405759', accent: '#75E3C8', soft: '#1D403C', error: '#FF98A3',
};

function createStyles(rtl: boolean) {
  const row = rtl ? 'row-reverse' : 'row';
  const align = rtl ? 'right' : 'left';
  return StyleSheet.create({
    row: { flexDirection: row },
    align: { textAlign: align },
    resendRow: { flexDirection: row, alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', columnGap: 6 },
    resendLink: { fontSize: 15, fontWeight: '700', lineHeight: 24 },
    code: {
      borderWidth: 1, borderRadius: 14,
      ...Platform.select({ android: { minHeight: 64 }, default: { paddingVertical: 14 } }),
    },
    codeText: { textAlign: 'center', fontSize: 28, letterSpacing: 8, writingDirection: 'ltr', includeFontPadding: false },
    page: { flex: 1 },
    scroll: {
      flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14,
      paddingTop: 20, paddingBottom: 24,
    },
    card: {
      width: '100%', maxWidth: 490, borderRadius: 26, gap: 17,
      ...Platform.select({ web: { writingDirection: 'ltr' }, default: { direction: 'ltr' } } as const),
      boxShadow: '0 12px 40px rgba(10, 60, 53, 0.08)',
    },
    header: { alignItems: 'center', gap: 5, marginBottom: 6 },
    badge: { width: 62, height: 62, borderRadius: 21, alignItems: 'center', justifyContent: 'center', marginBottom: 7 },
    title: { fontSize: 29, fontWeight: '800', textAlign: 'center' },
    subtitle: { fontSize: 15, lineHeight: 24, textAlign: 'center', writingDirection: rtl ? 'rtl' : 'ltr' },
    names: { flexDirection: row, gap: 12 },
    stacked: { gap: 17 },
    field: { flexGrow: 1, flexShrink: 1, flexBasis: 'auto', minWidth: 0, gap: 7 },
    label: { fontSize: 15, fontWeight: '600', textAlign: align },
    control: { flexDirection: rtl ? 'row' : 'row-reverse', alignItems: 'center', minHeight: 52, borderWidth: 1, borderRadius: 13 },
    input: {
      minWidth: 0, outlineWidth: 0,
      // Keep the full single-line height available to Android's EditText.
      ...Platform.select({
        android: { minHeight: 50, paddingVertical: 0, textAlignVertical: 'center' },
        default: { paddingVertical: 12 },
      } as const),
    },
    inputText: { textAlign: align, fontSize: 16, paddingHorizontal: 13, includeFontPadding: false },
    ltrInput: { writingDirection: 'ltr', textAlign: 'left' },
    toggle: { width: 46, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
    error: { textAlign: align, fontSize: 13 },
    button: {
      marginTop: 6, borderRadius: 14, minHeight: 54, padding: 12, gap: 10,
      flexDirection: row, alignItems: 'center', justifyContent: 'center',
    },
    buttonText: { fontSize: 17, fontWeight: '700' },
  });
}

export const localizedStyles = { ar: createStyles(true), en: createStyles(false) };
