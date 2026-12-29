/**
 * Learn more about light and dark modes:
 * https://docs.expo.dev/guides/color-schemes/
 */

import { useAppearance } from '@mustafaaldhaifi/auth-ui';
import { Colors } from '@/constants/theme';

export function useTheme() {
  const { scheme } = useAppearance();
  return Colors[scheme];
}
