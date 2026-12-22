import * as Device from 'expo-device';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

export type Signup = { first: string; last: string; email: string; password: string };
type CodeResponse = { code_identifier: string; expire_at: string };
export type Attempt = CodeResponse & { identifier: string; resendAt: number };

// Both signup and resend issue five-minute codes, including when reusing an active code.
export const codeLifetimeMinutes = 5;

export function verificationTimes(attempt: Attempt) {
  const expiresAt = Date.parse(attempt.expire_at);
  return { expiresAt, resendAt: attempt.resendAt, closeAt: expiresAt + 3 * 60_000 };
}

const messages: Record<number, string> = {
  1008: 'تعذّر التحقق من مصدر الطلب.',
  2001: 'راجع الاسم والبريد الإلكتروني وكلمة المرور.',
  2003: 'منصة الجهاز غير مدعومة.',
  3001: 'تعذّر العثور على الجهاز. ابدأ التسجيل من جديد.',
  3002: 'معرّف الجهاز مفقود. ابدأ التسجيل من جديد.',
  3003: 'معرّف الجهاز غير صالح.',
  4001: 'البريد الإلكتروني مسجّل مسبقًا.',
  4003: 'هذا الحساب مسجّل مسبقًا.',
  5001: 'الرمز غير صحيح أو انتهت صلاحيته.',
  5002: 'محاولة التسجيل غير صالحة. ابدأ التسجيل من جديد.',
  5003: 'تعذّر إرسال رمز التحقق. حاول لاحقًا.',
  9001: 'حدث خطأ في الخادم. حاول لاحقًا.',
};

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const unavailable = 'تعذّر الاتصال بالخادم. تحقق من الاتصال وحاول مجددًا.';


const origin = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '');
const web = Platform.OS === 'web';
const storageKey = 'signup.' + encodeURIComponent(origin || '').replace(/%/g, '_');

function parseAttempt(data: Partial<Attempt> | null): Attempt | null {
  if (typeof data?.identifier !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.identifier) ||
      typeof data.code_identifier !== 'string' || !uuid.test(data.code_identifier) ||
      typeof data.expire_at !== 'string' || !Number.isFinite(Date.parse(data.expire_at))) return null;
  // NOTE: Only legacy records lack a locally recorded cooldown.
  const resendAt = typeof data.resendAt === 'number' && Number.isFinite(data.resendAt)
    ? data.resendAt
    : Date.parse(data.expire_at) - codeLifetimeMinutes * 60_000 + 30_000;
  return { identifier: data.identifier, code_identifier: data.code_identifier, expire_at: data.expire_at, resendAt };
}

export async function saveAttempt(attempt: Attempt | null) {
  if (web) {
    if (attempt) localStorage.setItem(storageKey, JSON.stringify(attempt));
    else localStorage.removeItem(storageKey);
  } else if (attempt) {
    await SecureStore.setItemAsync(storageKey, JSON.stringify(attempt));
  } else {
    await SecureStore.deleteItemAsync(storageKey);
  }
}

/**
 * Restore only public signup metadata.
 * 1. Read the record for this server after mounting.
 * 2. Drop malformed records and attempts past the resend grace period.
 */
export async function restoreAttempt() {
  // STEP 1: Avoid browser storage during static rendering.
  const raw = web ? localStorage.getItem(storageKey) : await SecureStore.getItemAsync(storageKey);
  if (!raw) return null;

  // STEP 2: Keep expired codes only during the three-minute resend window.
  let attempt = null;
  try {
    attempt = parseAttempt(JSON.parse(raw));
  } catch {
    // An incomplete write can leave invalid JSON.
  }
  if (!attempt || Date.now() >= verificationTimes(attempt).closeAt) {
    await saveAttempt(null);
    return null;
  }
  return attempt;
}

/**
 * Send a signup request using the installation that started it.
 * 1. Resolve the backend, platform and installation.
 * 2. Post the action fields with a timeout.
 * 3. Map failures and persist the native ID on initial registration.
 */
async function request(action: 'register' | 'verify-code' | 'resend-code', fields: Record<string, unknown>) {
  // STEP 1: Browsers use the same-origin rewrite and an HttpOnly cookie.
  if (!origin || !/^https:\/\/[^/?#@\s]+$/i.test(origin) &&
      !(__DEV__ && /^http:\/\/[^/?#@\s]+$/i.test(origin))) {
    throw new Error('رابط خادم التسجيل غير مضبوط.');
  }
  const platform = web ? 3 : Platform.OS === 'android' ? 1 : 2;
  const key = 'installation_id.' + new URL(origin).hostname;
  const installation = web ? null : await SecureStore.getItemAsync(key).catch(() => {
    throw new Error('تعذّر قراءة معرّف الجهاز.');
  });


  // STEP 2: Apply the same timeout and installation context to all three requests.
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  let response: Response;
  let data;
  try {
    response = await fetch((web ? '' : origin) + '/api/' + action, {
      method: 'POST',
      credentials: web ? 'same-origin' : 'omit',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        ...fields,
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

  // STEP 3: Only initial registration returns a native installation ID.
  if (response.status === 404) throw new Error('مسار التسجيل غير موجود. راجع عنوان الخادم.');
  if (!response.ok) throw new Error(messages[data?.code] || 'تعذّر إتمام الطلب. حاول مجددًا.');
  if (!web && action === 'register' && installation !== data?.installation_id) {
    if (!uuid.test(data?.installation_id)) throw new Error('معرّف الجهاز غير صالح.');
    await SecureStore.setItemAsync(key, data.installation_id).catch(() => {
      throw new Error('تعذّر حفظ معرّف الجهاز. أعد المحاولة.');
    });
  }
  return data;
}

function readAttempt(identifier: string, data: CodeResponse): Attempt {
  // NOTE: The server can reuse a code, so its expiry cannot date this response.
  const attempt = parseAttempt({ ...data, identifier, resendAt: Date.now() + 30_000 });
  if (!attempt) throw new Error('استجابة غير متوقعة من خادم التسجيل.');
  return attempt;
}

export async function register(input: Signup): Promise<Attempt> {
  const identifier = input.email.trim().toLowerCase();
  const data = await request('register', {
    first_name: input.first.trim(),
    last_name: input.last.trim(),
    identifier,
    password: input.password,
    device_detail: {
      name: (Device.modelName || (web ? 'Web' : Platform.OS)).slice(0, 100),
      os_version: ([Device.osName, Device.osVersion].filter(Boolean).join(' ') || Platform.OS).slice(0, 50),
    },
  });
  return readAttempt(identifier, data);
}

export async function resendCode({ identifier, code_identifier }: Attempt) {
  const data = await request('resend-code', { identifier, code_identifier });
  return readAttempt(identifier, data);
}

export async function verifyCode({ identifier, code_identifier }: Attempt, code: string) {
  const data = await request('verify-code', { identifier, code_identifier, code });
  if (data?.success !== true) throw new Error('تعذّر تأكيد الحساب. حاول مجددًا.');
}
