import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import {
  Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet,
  Text, TextInput, useColorScheme, useWindowDimensions, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BottomTabInset } from '@/constants/theme';

const light = {
  canvas: '#EDF6F4', surface: '#FFFFFF', ink: '#132F32', muted: '#526B70',
  border: '#CDDCD9', accent: '#006F62', soft: '#DEF6EE', error: '#B52638',
};
const dark = {
  canvas: '#0C171A', surface: '#142427', ink: '#F1FAF8', muted: '#ADC2C2',
  border: '#405759', accent: '#75E3C8', soft: '#1D403C', error: '#FF98A3',
};

const initial = { first: '', last: '', email: '', password: '', confirmation: '' };
type Field = keyof typeof initial;
const labels = {
  first: 'الاسم الأول', last: 'اسم العائلة', email: 'البريد الإلكتروني',
  password: 'كلمة المرور', confirmation: 'تأكيد كلمة المرور',
};
const hints = {
  first: 'مثال محمد', last: 'مثال أحمد', email: 'name@example.com',
  password: '٨ أحرف على الأقل', confirmation: 'أعد كتابة كلمة المرور',
};

/**
 * Validate the draft locally without changing the password.
 * 1. Reject empty fields and malformed email addresses.
 * 2. Check password length and exact confirmation.
 */
function fieldError(key: Field, values: typeof initial) {
  // STEP 1: Reject blank input before checking the email format.
  const value = values[key];
  if (!value.trim()) return 'هذا الحقل مطلوب';
  if (key === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) {
    return 'أدخل بريدًا إلكترونيًا صحيحًا';
  }

  // STEP 2: Compare the original strings, including any spaces.
  if (key === 'password' && value.length < 8) return 'استخدم ٨ أحرف على الأقل';
  if (key === 'confirmation' && value !== values.password) return 'كلمتا المرور غير متطابقتين';
  return '';
}

/**
 * Present the registration form on the register screen.
 * 1. Keep the draft and visibility settings in memory.
 * 2. Show field errors after blur or a local submission attempt.
 * 3. Render the responsive form and report validation without creating an account.
 */
export default function RegisterScreen() {
  // STEP 1: Keep all form state local to this screen.
  const colors = useColorScheme() === 'dark' ? dark : light;
  const { width } = useWindowDimensions();
  const [values, setValues] = useState(initial);
  const [visited, setVisited] = useState<Partial<Record<Field, boolean>>>({});
  const [visible, setVisible] = useState<Partial<Record<Field, boolean>>>({});
  const [focused, setFocused] = useState<Field>();
  const [submitted, setSubmitted] = useState(false);
  const valid = (Object.keys(initial) as Field[]).every(key => !fieldError(key, values));

  // STEP 2: Apply the appropriate input behavior and feedback for each field.
  function renderField(key: Field) {
    const secret = key === 'password' || key === 'confirmation';
    const email = key === 'email';
    const error = visited[key] && fieldError(key, values);
    const borderColor = error ? colors.error : focused === key ? colors.accent : colors.border;
    return (
      <View style={styles.field}>
        <Text style={[styles.label, { color: colors.ink }]}>{labels[key]}</Text>
        <View style={[styles.control, { borderColor }]}>
          {secret && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={visible[key] ? 'إخفاء ' + labels[key] : 'إظهار ' + labels[key]}
              onPress={() => setVisible(prev => ({ ...prev, [key]: !prev[key] }))}
              style={styles.toggle}>
              <SymbolView
                name={visible[key]
                  ? { ios: 'eye.slash', android: 'visibility_off', web: 'visibility_off' }
                  : { ios: 'eye', android: 'visibility', web: 'visibility' }}
                size={21} tintColor={colors.muted}
              />
            </Pressable>
          )}
          <TextInput
            accessibilityLabel={labels[key]}
            value={values[key]}
            placeholder={hints[key]}
            placeholderTextColor={colors.muted}
            maxLength={secret ? 128 : email ? 254 : 80}
            autoCorrect={false}
            autoCapitalize={secret || email ? 'none' : 'words'}
            autoComplete={secret ? 'new-password' : email ? 'email' : key === 'first' ? 'given-name' : 'family-name'}
            keyboardType={email ? 'email-address' : 'default'}
            secureTextEntry={secret && !visible[key]}
            selectionColor={colors.accent}
            style={[styles.input, { color: colors.ink }]}
            onFocus={() => setFocused(key)}
            onBlur={() => {
              setFocused(undefined);
              setVisited(prev => ({ ...prev, [key]: true }));
            }}
            onChangeText={text => {
              setValues(prev => ({ ...prev, [key]: text }));
              setSubmitted(false);
            }}
          />
        </View>
        {error && <Text accessibilityLiveRegion="polite" style={[styles.error, { color: colors.error }]}>{error}</Text>}
      </View>
    );
  }

  // STEP 3: Stack the names on narrow screens and limit submission to local feedback.
  return (
    <SafeAreaView style={[styles.page, { backgroundColor: colors.canvas }]} edges={['top', 'left', 'right']}>
      <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={[styles.card, { backgroundColor: colors.surface, padding: width < 480 ? 20 : 34 }]}>
            <View style={styles.header}>
              <View style={[styles.badge, { backgroundColor: colors.soft }]}>
                <SymbolView name={{ ios: 'person.badge.plus', android: 'person_add', web: 'person_add' }}
                  tintColor={colors.accent} size={32} />
              </View>
              <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>إنشاء حساب</Text>
              <Text style={[styles.subtitle, { color: colors.muted }]}>أدخل بياناتك لإنشاء حساب جديد</Text>
            </View>
            <View style={width >= 360 ? styles.names : styles.stacked}>
              {renderField('first')}
              {renderField('last')}
            </View>
            {renderField('email')}
            {renderField('password')}
            {renderField('confirmation')}
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                Keyboard.dismiss();
                setVisited({ first: true, last: true, email: true, password: true, confirmation: true });
                setSubmitted(valid);
              }}
              style={({ pressed }) => [styles.button, { backgroundColor: colors.accent, opacity: pressed ? 0.8 : 1 }]}>
              <Text style={[styles.buttonText, { color: colors.surface }]}>إنشاء الحساب</Text>
              <SymbolView name={{ ios: 'arrow.left', android: 'arrow_back', web: 'arrow_back' }}
                tintColor={colors.surface} size={21} />
            </Pressable>
            {submitted && (
              <Text accessibilityLiveRegion="polite" style={[styles.subtitle, { color: colors.accent }]}>
                البيانات صالحة. هذه معاينة فقط، ولم يتم إنشاء حساب.
              </Text>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  scroll: {
    flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14,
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
