import * as Device from 'expo-device';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const messages: Record<number, string> = {
  1011: 'أكمل التحقق الأمني للمتابعة.',
  1012: 'فشل التحقق الأمني أو انتهت صلاحيته. حاول مجددًا.',
  1013: 'خدمة التحقق الأمني غير متاحة حاليًا.',
  1005: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
  9002: 'خدمة تسجيل الدخول غير متاحة الآن.',
  9003: 'خدمة الجلسات غير متاحة الآن.',
  1008: 'تعذّر التحقق من مصدر الطلب.',
  2001: 'راجع البيانات المدخلة.',
  2003: 'منصة الجهاز غير مدعومة.',
  3001: 'تعذّر العثور على الجهاز. ابدأ التسجيل من جديد.',
  3002: 'معرّف الجهاز مفقود. ابدأ التسجيل من جديد.',
  3003: 'معرّف الجهاز غير صالح.',
  4001: 'البريد الإلكتروني مسجّل مسبقًا.',
  4003: 'هذا الحساب مسجّل مسبقًا.',
  5006: 'انتظر 30 ثانية قبل طلب رمز جديد.',
  5001: 'الرمز غير صحيح أو انتهت صلاحيته.',
  5002: 'محاولة التسجيل غير صالحة. ابدأ التسجيل من جديد.',
  5003: 'تعذّر إرسال رمز التحقق. حاول لاحقًا.',
  9001: 'حدث خطأ في الخادم. حاول لاحقًا.',
};

export const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const unavailable = 'تعذّر الاتصال بالخادم. تحقق من الاتصال وحاول مجددًا.';

export const origin = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '');
export const web = Platform.OS === 'web';

export class ApiError extends Error {
  constructor(readonly code: number) {
    super(messages[code] || 'تعذّر إتمام الطلب. حاول مجددًا.');
  }
}

/**
 * Send authentication requests with their device context.
 * 1. Resolve the backend, platform and installation.
 * 2. Send the action fields with a timeout.
 * 3. Map failures and persist the native ID for login, registration or recovery.
 */
export async function request(
  action: 'forgot-password' | 'reset-password' | 'register' | 'verify-code' | 'resend-code' | 'login' | 'logout' | 'profile' | 'sessions' | 'refresh-token',
  fields: Record<string, unknown>,
  accessToken?: string,
) {
  // STEP 1: Browsers use the same-origin rewrite and an HttpOnly cookie.
  if (!origin || !/^https:\/\/[^/?#@\s]+$/i.test(origin) &&
      !(__DEV__ && /^http:\/\/[^/?#@\s]+$/i.test(origin))) {
    throw new Error('رابط خادم المصادقة غير مضبوط.');
  }
  const establishesDevice = action === 'register' || action === 'login' || action === 'forgot-password';
  const platform = web ? 3 : Platform.OS === 'android' ? 1 : 2;
  const key = 'installation_id.' + new URL(origin).hostname;
  const installation = web ? null : await SecureStore.getItemAsync(key).catch(() => {
    throw new Error('تعذّر قراءة معرّف الجهاز.');
  });

  // STEP 2: Apply the same timeout and installation context to all authentication requests.
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  let response: Response;
  let data;
  try {
    response = await fetch((web ? '' : origin) + '/api/' + action, {
      method: 'POST',
      credentials: web ? 'same-origin' : 'omit',
      headers: {
        'Content-Type': 'application/json',
        ...(!web && accessToken && { Authorization: 'Bearer ' + accessToken }),
      },
      signal: controller.signal,
      body: JSON.stringify({
        ...fields,
        ...(establishesDevice && {
          device_detail: {
            name: (Device.modelName || (web ? 'Web' : Platform.OS)).slice(0, 100),
            os_version: ([Device.osName, Device.osVersion].filter(Boolean).join(' ') || Platform.OS).slice(0, 50),
          },
        }),
        platform_id: platform,
        ...(installation && { installation_id: installation }),
      }),
    });
    data = response.status === 404 ? null : await response.json();
  } catch {
    throw new Error(controller.signal.aborted ? 'انتهت مهلة الطلب. حاول مجددًا.' : unavailable);
  } finally {
    clearTimeout(timeout);
  }

  // STEP 3: Login, registration and recovery can establish a new installation.
  if (response.status === 404) throw new Error('مسار المصادقة غير موجود. راجع عنوان الخادم.');
  if (!response.ok) throw new ApiError(data?.code);
  if (!web && establishesDevice && installation !== data?.installation_id) {
    if (!uuid.test(data?.installation_id)) throw new Error('معرّف الجهاز غير صالح.');
    await SecureStore.setItemAsync(key, data.installation_id).catch(() => {
      throw new Error('تعذّر حفظ معرّف الجهاز. أعد المحاولة.');
    });
  }
  return data;
}
