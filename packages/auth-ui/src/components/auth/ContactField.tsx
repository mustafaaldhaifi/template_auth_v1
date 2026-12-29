import { useAuthFeatures } from '../../provider';
import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js';
import { useState, type ReactNode } from 'react';
import { Keyboard, Pressable, Text, View } from 'react-native';

import { PhoneField } from '../../components/auth/PhoneField';
import { useAppearance } from '../../hooks/use-appearance';
import { useLanguage } from '../../hooks/use-language';

const labels = {
  login: ['signInWithPhone', 'signInWithEmail'],
  register: ['registerWithPhone', 'registerWithEmail'],
  recovery: ['recoverWithPhone', 'recoverWithEmail'],
} as const;

export function usePhoneDraft() {
  const [country, setCountry] = useState<CountryCode>('SA');
  const [phone, setPhone] = useState('');
  const parsed = parsePhoneNumberFromString(phone, country);
  const number = parsed?.isValid() && parsed.country === country ? parsed.number : '';
  return { country, setCountry, phone, setPhone, number };
}

type Props = {
  draft: ReturnType<typeof usePhoneDraft>;
  clearError: () => void;
  purpose: keyof typeof labels;
  byPhone: boolean;
  disabled: boolean;
  onToggle: () => void;
  children: ReactNode;
};

export function ContactField({ draft, clearError, purpose, byPhone, disabled, onToggle, children }: Props) {
  const { AUTH_FEATURES } = useAuthFeatures();
  const { colors } = useAppearance();
  const { styles, t } = useLanguage();
  const { country, setCountry, phone, setPhone } = draft;
  const usernames = purpose === 'login' && AUTH_FEATURES.usernameLogin;
  const label = usernames ? (AUTH_FEATURES.emailLogin ? 'emailOrUsername' : 'username') : 'email';
  const toggle = usernames && byPhone
    ? (AUTH_FEATURES.emailLogin ? 'identifierSwitch' : 'usernameSwitch')
    : labels[purpose][byPhone ? 1 : 0];

  return (
    <View style={styles.field}>
      <View style={[styles.resendRow, { justifyContent: 'space-between' }]}>
        <Text style={[styles.label, { color: colors.ink }]}>{t(byPhone ? 'phoneNumber' : label)}</Text>
        {(AUTH_FEATURES.emailLogin || usernames) && AUTH_FEATURES.phoneLogin && <Pressable accessibilityRole="button" disabled={disabled} hitSlop={6}
          style={{ maxWidth: '100%' }} onPress={() => { Keyboard.dismiss(); onToggle(); }}>
          <Text style={[styles.resendLink, styles.align, { color: colors.accent }]}>
            {t(toggle)}
          </Text>
        </Pressable>}
      </View>
      {byPhone ? (
        <PhoneField valid={!!draft.number} country={country} phone={phone} disabled={disabled}
          onCountryChange={value => { setCountry(value); clearError(); }}
          onChange={value => { setPhone(value); clearError(); }} />
      ) : children}
    </View>
  );
}
