import * as SecureStore from 'expo-secure-store';

import { origin, request, web } from './request';

/**
 * Sign in on the current installation.
 * 1. Send the normalized email and unmodified password.
 * 2. Confirm browser cookie issuance or validate and store the native session.
 */
export async function login(email: string, password: string) {
  // STEP 1: The request helper supplies platform, installation and device details.
  const data = await request('login', { identifier: email.trim().toLowerCase(), password });
  const invalid = 'استجابة غير متوقعة من خادم تسجيل الدخول.';

  // STEP 2: Keep browser credentials exclusively in server-issued HttpOnly cookies.
  if (web) {
    if (data?.success !== true) throw new Error(invalid);
    return;
  }
  if (!origin || typeof data?.access_token !== 'string' || !data.access_token ||
      typeof data.refresh_token !== 'string' || !data.refresh_token || !(data.expires_in > 0)) {
    throw new Error(invalid);
  }
  const session = {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: Date.now() + data.expires_in * 1000,
  };
  await SecureStore.setItemAsync('session.' + new URL(origin).hostname, JSON.stringify(session)).catch(() => {
    throw new Error('تعذّر حفظ الجلسة على الجهاز. أعد المحاولة.');
  });
}
