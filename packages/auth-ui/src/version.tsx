import { createContext, useContext } from 'react';
import { Platform, Text } from 'react-native';

import { useAppearance } from './hooks/use-appearance';

// Both src/ and the installed dist/ sit directly under the package manifest.
const { version } = require('../package.json') as { version: string };

export const VersionVisibility = createContext(true);

export function VersionFooter() {
  const visible = useContext(VersionVisibility);
  const { colors } = useAppearance();
  if (Platform.OS !== 'web' || !visible) return null;

  return (
    <Text selectable style={{ color: colors.muted, fontSize: 12, textAlign: 'center',
      writingDirection: 'ltr', marginTop: 16, marginBottom: 4 }}>
      {'v' + version}
    </Text>
  );
}
