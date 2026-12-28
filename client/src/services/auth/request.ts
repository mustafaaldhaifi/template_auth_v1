import * as Device from 'expo-device';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import type { TranslationKey } from '@/constants/en';

const messages: Record<number, TranslationKey> = {
  1022: 'featureDisabled',
  1021: 'accountDisabled',
  1016: 'googleLinkPrompt',
  1017: 'googleFailed',
  1018: 'googleConflict',
  1019: 'googleUnavailable',
  1011: 'securityCheckRequired',
  1012: 'securityCheckFailed',
  1013: 'securityCheckUnavailable',
  1014: 'loginRateLimited',
  1015: 'loginRateLimited',
  1005: 'invalidCredentials',
  9002: 'signInUnavailable',
  9003: 'sessionsUnavailable',
  1008: 'invalidOrigin',
  2001: 'invalidInput',
  2003: 'unsupportedPlatform',
  3001: 'deviceNotFound',
  3002: 'missingDeviceId',
  3003: 'invalidDeviceId',
  4002: 'accountAlreadyRegistered',
  4001: 'emailAlreadyRegistered',
  4003: 'accountAlreadyRegistered',
  5006: 'resendCooldown',
  5001: 'invalidOrExpiredCode',
  5002: 'invalidRegistration',
  5003: 'codeSendFailed',
  9001: 'serverError',
};

export const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const unavailable = 'connectionFailed';

export const origin = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '');
export const web = Platform.OS === 'web';

/** Normalize fractional seconds for display only. Restoration requires the original string. */
export function restoreTime(value: unknown) {
  return typeof value === 'string' ? Date.parse(value.replace(/(\.\d{3})\d+Z$/, '$1Z')) : NaN;
}

export class ApiError extends Error {
  constructor(readonly code: number, readonly retryAfter?: number, readonly linkEmail?: string,
    readonly restoreBefore?: string) {
    super(messages[code] || 'requestRetry');
  }
}

/**
 * Send authentication requests with their device context.
 * 1. Resolve the backend, platform and installation.
 * 2. Send the action fields with a timeout.
 * 3. Preserve verified restoration deadlines, map failures and persist the native ID for login, registration or recovery.
 */
export async function request(
  action: 'forgot-password' | 'reset-password' | 'register' | 'verify-code' | 'resend-code' | 'login' | 'logout' | 'profile' | 'sessions' | 'refresh-token',
  fields: Record<string, unknown>,
  accessToken?: string,
) {
  // STEP 1: Browsers use the same-origin rewrite and an HttpOnly cookie.
  if (!origin || !/^https:\/\/[^/?#@\s]+$/i.test(origin) &&
      !(__DEV__ && /^http:\/\/[^/?#@\s]+$/i.test(origin))) {
    throw new Error('authUrlMissing');
  }
  const establishesDevice = action === 'register' || action === 'login' || action === 'forgot-password';
  const platform = web ? 3 : Platform.OS === 'android' ? 1 : 2;
  const key = 'installation_id.' + new URL(origin).hostname;
  const installation = web ? null : await SecureStore.getItemAsync(key).catch(() => {
    throw new Error('deviceIdReadFailed');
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
    throw new Error(controller.signal.aborted ? 'requestTimeout' : unavailable);
  } finally {
    clearTimeout(timeout);
  }

  // STEP 3: Login, registration and recovery can establish a new installation.
  if (response.status === 404) throw new Error('authEndpointMissing');
  if (!response.ok) {
    const wait = Number(response.headers.get('Retry-After') ?? data?.retry_after);
    throw new ApiError(data?.code, Number.isSafeInteger(wait) && wait > 0 ? wait : undefined,
      data?.code === 1016 && typeof data.email === 'string' ? data.email : undefined,
      data?.code === 1020 && Number.isFinite(restoreTime(data.restore_before))
        ? data.restore_before : undefined);
  }
  if (!web && establishesDevice && installation !== data?.installation_id) {
    if (!uuid.test(data?.installation_id)) throw new Error('invalidDeviceId');
    await SecureStore.setItemAsync(key, data.installation_id).catch(() => {
      throw new Error('deviceIdSaveFailed');
    });
  }
  return data;
}
