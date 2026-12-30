import { useAuthFeatures } from '@mustafaaldhaifi/auth-ui';
import { Stack } from 'expo-router';

export const unstable_settings = { anchor: 'login' };

export default function AuthLayout() {
  const { registrationEnabled, recoveryEnabled } = useAuthFeatures();
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="login" />
      <Stack.Protected guard={registrationEnabled}>
        <Stack.Screen name="register" />
      </Stack.Protected>
      <Stack.Protected guard={recoveryEnabled}>
        <Stack.Screen name="forgot-password" />
      </Stack.Protected>
    </Stack>
  );
}
