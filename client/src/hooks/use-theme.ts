/**
 * Learn more about light and dark modes:
 * https://docs.expo.dev/guides/color-schemes/
 */

import { Colors } from '@/constants/theme';
import { useAppearance } from '@/hooks/use-appearance';

export function useTheme() {
  const { scheme } = useAppearance();
  return Colors[scheme];
}
