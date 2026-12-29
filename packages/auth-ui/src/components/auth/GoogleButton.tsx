import { publicAuth } from '../../public-auth';
import Constants from 'expo-constants';
import { useRef } from 'react';
import { Platform, Text } from 'react-native';
import { useAppearance } from '../../hooks/use-appearance';
import { useLanguage } from '../../hooks/use-language';

export type GoogleButtonProps = {
  clientId: string;
  disabled: boolean;
  onToken: (token: string) => void;
  onFailure: () => void;
};

const iosClientId = publicAuth.GOOGLE_IOS_CLIENT_ID?.trim();

export function GoogleButton({ clientId, disabled, onToken, onFailure }: GoogleButtonProps) {
  const { scheme, colors } = useAppearance();
  const { styles, t } = useLanguage();
  const pending = useRef(false);
  if (Constants.executionEnvironment === 'storeClient' || (Platform.OS === 'ios' && !iosClientId)) {
    return <Text style={[styles.subtitle, { color: colors.muted }]}>{t('googleUnavailable')}</Text>;
  }
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- Expo Go has no Google native module.
  const sdk = require('@react-native-google-signin/google-signin') as typeof import('@react-native-google-signin/google-signin', { with: { 'resolution-mode': 'import' } });
  const { GoogleSignin, GoogleSigninButton } = sdk;

  /**
   * Obtain an ID token using the installed platform SDK.
   * 1. Prevent overlapping account pickers and check Android availability.
   * 2. Ignore cancellation and forward only a successful credential.
   * 3. Release the picker on every outcome.
   */
  async function selectAccount() {
    // STEP 1: The backend verifies the web audience on both mobile platforms.
    if (pending.current || disabled) return;
    pending.current = true;
    try {
      GoogleSignin.configure({ webClientId: clientId, iosClientId });
      if (Platform.OS === 'android') await GoogleSignin.hasPlayServices();
      // STEP 2: The ID token stays in memory.
      const result = await GoogleSignin.signIn();
      if (result.type === 'cancelled') return;
      if (result.data.idToken) onToken(result.data.idToken);
      else onFailure();
    } catch {
      onFailure();
    } finally {
      // STEP 3: Permit a fresh selection after cancellation or failure.
      pending.current = false;
    }
  }
  return <GoogleSigninButton accessibilityLabel={t('googleContinue')} color={scheme}
    style={{ width: '100%', height: 50 }} size={GoogleSigninButton.Size.Wide}
    disabled={disabled} onPress={selectAccount} />;
}
