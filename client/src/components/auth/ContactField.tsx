import type { CountryCode } from 'libphonenumber-js';
import { useState, type ReactNode } from 'react';
import { Keyboard, Pressable, Text, View } from 'react-native';

import { PhoneField } from '@/components/auth/PhoneField';
import { useAppearance } from '@/hooks/use-appearance';
import { useLanguage } from '@/hooks/use-language';

const labels = {
  login: ['signInWithPhone', 'signInWithEmail'],
  register: ['registerWithPhone', 'registerWithEmail'],
  recovery: ['recoverWithPhone', 'recoverWithEmail'],
} as const;

type Props = {
  purpose: keyof typeof labels;
  byPhone: boolean;
  disabled: boolean;
  onToggle: () => void;
  children: ReactNode;
};

export function ContactField({ purpose, byPhone, disabled, onToggle, children }: Props) {
  const { colors } = useAppearance();
  const { styles, t } = useLanguage();
  const [country, setCountry] = useState<CountryCode>('SA');
  const [phone, setPhone] = useState('');

  return (
    <View style={styles.field}>
      <View style={[styles.resendRow, { justifyContent: 'space-between' }]}>
        <Text style={[styles.label, { color: colors.ink }]}>{t(byPhone ? 'phoneNumber' : 'email')}</Text>
        <Pressable accessibilityRole="button" disabled={disabled} hitSlop={6}
          style={{ maxWidth: '100%' }} onPress={() => { Keyboard.dismiss(); onToggle(); }}>
          <Text style={[styles.resendLink, styles.align, { color: colors.accent }]}>
            {t(labels[purpose][byPhone ? 1 : 0])}
          </Text>
        </Pressable>
      </View>
      {byPhone ? (
        <PhoneField country={country} onCountryChange={setCountry} phone={phone} onChange={setPhone} />
      ) : children}
    </View>
  );
}
