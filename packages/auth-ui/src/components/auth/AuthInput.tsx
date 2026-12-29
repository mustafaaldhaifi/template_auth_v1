import { StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';

import { useAppearance } from '../../hooks/use-appearance';
import { useLanguage } from '../../hooks/use-language';

type Props = Omit<TextInputProps, 'style' | 'placeholderTextColor'> & {
  kind?: 'name' | 'credential' | 'code';
  value: string;
  placeholder: string;
};

export function AuthInput({ kind = 'credential', value, placeholder, ...props }: Props) {
  const { colors } = useAppearance();
  const { styles } = useLanguage();
  const code = kind === 'code';
  const textStyle = code ? styles.codeText : [styles.inputText, kind === 'credential' && styles.ltrInput];

  return (
    <View style={code ? undefined : local.field}>
      <TextInput {...props} value={value} multiline={false} numberOfLines={1}
        style={[styles.input, textStyle, code && styles.code, { color: colors.ink, borderColor: colors.border }]} />
      {/* Keep the hint outside the editable text's horizontal scroll area. */}
      {!value && (
        <View pointerEvents="none" aria-hidden style={[StyleSheet.absoluteFill, local.overlay]}>
          <Text numberOfLines={1} ellipsizeMode="tail"
            style={[textStyle, kind === 'name' && local.nameHint, { color: colors.muted }]}>
            {placeholder}
          </Text>
        </View>
      )}
    </View>
  );
}

const local = StyleSheet.create({
  field: { flex: 1, minWidth: 0 },
  nameHint: { fontSize: 14 },
  overlay: { justifyContent: 'center', overflow: 'hidden' },
});
