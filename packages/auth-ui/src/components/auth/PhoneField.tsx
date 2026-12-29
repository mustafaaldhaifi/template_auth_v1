import { getCountries, getCountryCallingCode, parseDigits, type CountryCode } from 'libphonenumber-js';
import { useMemo, useState } from 'react';
import {
  FlatList, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, View,
} from 'react-native';

import { AuthInput } from '../../components/auth/AuthInput';
import { countries } from '../../constants/countries';
import { useAppearance } from '../../hooks/use-appearance';
import { useLanguage } from '../../hooks/use-language';

type Props = {
  disabled: boolean;
  valid: boolean;
  country: CountryCode;
  onCountryChange: (country: CountryCode) => void;
  phone: string;
  onChange: (phone: string) => void;
};

function flag(code: string) {
  return String.fromCodePoint(...Array.from(code, letter => 0x1f1e6 + letter.charCodeAt(0) - 65));
}

function searchable(text: string) {
  return text.toLowerCase().replace(/[أإآ]/g, 'ا').replace(/[\u064b-\u065f]/g, '');
}

/**
 * Pair a national number with a searchable calling code.
 * 1. Validate nonempty numbers after editing.
 * 2. Match both languages and numeric prefixes in the localized list.
 * 3. Keep the digits left-to-right and dismiss the picker on selection or cancellation.
 */
export function PhoneField({ valid, disabled, country, onCountryChange, phone, onChange }: Props) {
  // STEP 1: Keep incomplete numbers free of errors while typing.
  const { colors } = useAppearance();
  const { styles, language, t } = useLanguage();
  const [editing, setEditing] = useState(false);
  const invalid = !editing && !!phone && !valid;

  // STEP 2: Normalize Arabic digits for calling code searches.
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const sorted = useMemo(() => getCountries().sort((a, b) =>
    countries[a][language].localeCompare(countries[b][language], language)), [language]);
  const term = searchable(query.trim());
  const digits = parseDigits(term);
  const results = !term ? sorted : sorted.filter(code => digits
    ? getCountryCallingCode(code).startsWith(digits)
    : searchable(countries[code].ar + ' ' + countries[code].en).includes(term));

  // STEP 3: Reset the search without clearing the selected country or number.
  function close() {
    Keyboard.dismiss();
    setOpen(false);
    setQuery('');
  }

  return (
    <>
      <View style={local.numberRow}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('countryCode') + ' ' + countries[country][language]}
          accessibilityValue={{ text: '+' + getCountryCallingCode(country) }}
          onPress={() => { Keyboard.dismiss(); setOpen(true); }}
          style={[styles.control, local.prefix, { borderColor: colors.border }]}>
          <Text style={[local.code, { color: colors.ink }]}>{flag(country)} +{getCountryCallingCode(country)} ▾</Text>
        </Pressable>
        <View style={[styles.control, local.number, { borderColor: invalid ? colors.error : colors.border }]}>
          <AuthInput accessibilityLabel={t('phoneNumber')} placeholder={t('phoneNumber')}
            editable={!disabled} keyboardType="phone-pad" autoComplete="tel-national" value={phone}
            onFocus={() => setEditing(true)} onBlur={() => setEditing(false)}
            onChangeText={value => onChange(parseDigits(value).slice(0, 15))} />
        </View>
      </View>
      {invalid && <Text accessibilityRole="alert" style={[styles.error, { color: colors.error }]}>{t('invalidPhone')}</Text>}
      <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={local.backdrop}>
          <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={close} />
          <View style={[styles.card, local.dialog, { backgroundColor: colors.surface }]}>
            <View style={[styles.row, local.header]}>
              <Text accessibilityRole="header" style={[styles.label, { color: colors.ink }]}>{t('countryCode')}</Text>
              <Pressable accessibilityRole="button" hitSlop={8} onPress={close}>
                <Text style={[styles.resendLink, { color: colors.accent }]}>{t('cancel')}</Text>
              </Pressable>
            </View>
            <View style={[styles.control, { borderColor: colors.border }]}>
              <AuthInput kind="name" accessibilityLabel={t('countrySearch')} placeholder={t('countrySearch')}
                value={query} onChangeText={setQuery} autoCorrect={false} autoCapitalize="none" />
            </View>
            <FlatList data={results} keyExtractor={code => code} keyboardShouldPersistTaps="handled"
              ListEmptyComponent={<Text style={[styles.subtitle, { color: colors.muted }]}>{t('noCountries')}</Text>}
              renderItem={({ item }) => (
                <Pressable accessibilityRole="button" accessibilityState={{ selected: item === country }}
                  onPress={() => { onCountryChange(item); close(); }}
                  style={({ pressed }) => [styles.row, local.option,
                    { backgroundColor: pressed || item === country ? colors.soft : colors.surface }]}>
                  <Text>{flag(item)}</Text>
                  <Text style={[styles.align, local.name, { color: colors.ink }]}>{countries[item][language]}</Text>
                  <Text style={[local.code, { color: colors.accent }]}>+{getCountryCallingCode(item)}</Text>
                </Pressable>
              )} />
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

const local = StyleSheet.create({
  numberRow: {
    flexDirection: 'row', gap: 8,
    ...Platform.select({ web: { writingDirection: 'ltr' }, default: { direction: 'ltr' } } as const),
  },
  prefix: { paddingHorizontal: 10 },
  code: { writingDirection: 'ltr', fontSize: 16, fontWeight: '600' },
  number: { flex: 1, minWidth: 0 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 16 },
  dialog: { height: '80%', maxHeight: 560, padding: 18, gap: 12 },
  header: { justifyContent: 'space-between', alignItems: 'center' },
  option: { alignItems: 'center', gap: 10, minHeight: 48, padding: 10, borderRadius: 10 },
  name: { flex: 1, fontSize: 16 },
});
