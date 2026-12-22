import * as SecureStore from 'expo-secure-store';

import { origin, request, web } from './request';

/**
 * End the current session without removing the installation ID.
 * 1. Read native credentials or let the browser send its cookie.
 * 2. Request revocation and keep the session on failure.
 * 3. Delete native credentials only after confirmation.
 */
export async function logout() {
  // STEP 1: An empty native store means there is no local session.
  let key: string | undefined;
  let token: string | undefined;
  if (!web) {
    if (!origin) throw new Error('رابط خادم المصادقة غير مضبوط.');
    key = 'session.' + new URL(origin).hostname;
    try {
      const saved = await SecureStore.getItemAsync(key);
      if (!saved) return;
      token = JSON.parse(saved).access_token;
      if (typeof token !== 'string' || !token) throw new Error();
    } catch {
      throw new Error('تعذّر قراءة الجلسة من الجهاز.');
    }
  }

  // STEP 2: Never treat a failed request as a successful logout.
  const result = await request('logout', {}, token);
  if (result?.success !== true) throw new Error('تعذّر تأكيد تسجيل الخروج.');

  // STEP 3: The browser applies the server's cookie deletions automatically.
  if (key) await SecureStore.deleteItemAsync(key).catch(() => {
    throw new Error('انتهت الجلسة، لكن تعذّر حذفها من الجهاز. أعد المحاولة.');
  });
}
