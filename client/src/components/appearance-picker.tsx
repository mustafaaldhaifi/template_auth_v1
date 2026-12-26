import { SymbolView } from 'expo-symbols';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { styles } from '@/components/auth/registration-styles';
import { appearanceLabels, useAppearance } from '@/hooks/use-appearance';

const options = [
  { id: 'light', icon: { ios: 'sun.max', android: 'light_mode', web: 'light_mode' } },
  { id: 'dark', icon: { ios: 'moon', android: 'dark_mode', web: 'dark_mode' } },
  { id: 'system', icon: { ios: 'circle.lefthalf.filled', android: 'contrast', web: 'contrast' } },
] as const;

export function AppearancePicker({ onClose }: { onClose: () => void }) {
  const { colors, preference, select } = useAppearance();

  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <View style={local.overlay}>
        <Pressable accessible={false} tabIndex={-1} style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={[styles.card, local.card, { backgroundColor: colors.surface }]}>
          <View style={local.header}>
            <Text accessibilityRole="header" style={[local.title, { color: colors.ink }]}>المظهر</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="إغلاق" onPress={onClose}
              style={[local.close, { backgroundColor: colors.canvas }]}>
              <SymbolView name={{ ios: 'xmark', android: 'close', web: 'close' }} size={20} tintColor={colors.ink} />
            </Pressable>
          </View>
          <ScrollView role="radiogroup" accessibilityLabel="المظهر" contentContainerStyle={local.options}>
            {options.map(({ id, icon }) => {
              const checked = preference === id;
              const tint = checked ? colors.accent : colors.ink;
              return (
                <Pressable key={id} accessibilityRole="radio" accessibilityLabel={appearanceLabels[id]}
                  aria-checked={checked} onPress={() => { select(id); onClose(); }}
                  style={({ pressed }) => [local.row, {
                    backgroundColor: checked || pressed ? colors.soft : colors.surface,
                    borderColor: checked ? colors.accent : colors.border,
                  }]}>
                  <SymbolView name={icon} size={23} tintColor={tint} />
                  <Text style={[local.label, { color: tint }]}>{appearanceLabels[id]}</Text>
                  <View style={[local.radio, { borderColor: checked ? tint : colors.muted }]}>
                    {checked && <View style={[local.dot, { backgroundColor: tint }]} />}
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const local = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20, backgroundColor: 'rgba(3, 20, 22, 0.55)' },
  card: { maxWidth: 410, maxHeight: '90%', padding: 20 },
  header: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 23, fontWeight: '700' },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22 },
  options: { gap: 10 },
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: 14, padding: 16, borderRadius: 15, borderWidth: 1 },
  label: { flex: 1, textAlign: 'right', fontSize: 17, fontWeight: '600' },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, justifyContent: 'center', alignItems: 'center' },
  dot: { width: 10, height: 10, borderRadius: 5 },
});
