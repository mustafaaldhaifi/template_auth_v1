import { AUTH_ERRORS, type AuthAction, type AuthErrorCode, type AuthFields, type AuthResponse } from '@mustafaaldhaifi/auth-types';
import type { AuthClientOptions } from './options';

export const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const unavailable = 'connectionFailed';

/** Normalize fractional seconds for display only. Restoration requires the original string. */
export function restoreTime(value: unknown) {
  return typeof value === 'string' ? Date.parse(value.replace(/(\.\d{3})\d+Z$/, '$1Z')) : NaN;
}

export class ApiError extends Error {
  constructor(readonly code: AuthErrorCode, readonly retryAfter?: number, readonly linkEmail?: string,
    readonly restoreBefore?: string, message = 'requestRetry') {
    super(message);
  }
}

export function validateOrigin({ origin, allowHttpInDevelopment }: Pick<AuthClientOptions, 'origin' | 'allowHttpInDevelopment'>) {
  if (!origin || !/^https:\/\/[^/?#@\s]+$/i.test(origin) &&
      !(allowHttpInDevelopment && /^http:\/\/[^/?#@\s]+$/i.test(origin))) {
    throw new Error('authUrlMissing');
  }
  return origin;
}

export function createRequest({ origin, platform, storage, deviceDetail, allowHttpInDevelopment,
  fetch: send = globalThis.fetch.bind(globalThis), errorMessages }: AuthClientOptions) {
  const web = platform === 3;
  /**
   * Send authentication requests with their device context.
   * 1. Resolve the backend, platform and installation.
   * 2. Send the action fields with a timeout.
   * 3. Preserve verified restoration deadlines, map failures and persist the native ID for login, registration or recovery.
   */
  return async function request<A extends AuthAction, F extends AuthFields[A]>(
    action: A,
    fields: F,
    accessToken?: string,
  ): Promise<AuthResponse<A, F>> {
    // STEP 1: Browsers use the same-origin rewrite and an HttpOnly cookie.
    const base = validateOrigin({ origin, allowHttpInDevelopment });
    const establishesDevice = action === 'register' || action === 'login' || action === 'forgot-password';
    const key = 'installation_id.' + new URL(base).hostname;
    const installation = web ? null : await storage.getItem(key).catch(() => {
      throw new Error('deviceIdReadFailed');
    });

    // STEP 2: Apply the same timeout and installation context to all authentication requests.
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    let response: Response;
    let data;
    try {
      response = await send((web ? '' : base) + '/api/' + action, {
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
            device_detail: deviceDetail(),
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
        data?.code === AUTH_ERRORS.GOOGLE_LINK_REQUIRED && typeof data.email === 'string' ? data.email : undefined,
        data?.code === AUTH_ERRORS.ACCOUNT_RESTORE_REQUIRED && Number.isFinite(restoreTime(data.restore_before))
          ? data.restore_before : undefined, errorMessages?.[data?.code as AuthErrorCode]);
    }
    if (!web && establishesDevice && installation !== data?.installation_id) {
      if (!uuid.test(data?.installation_id)) throw new Error('invalidDeviceId');
      await storage.setItem(key, data.installation_id).catch(() => {
        throw new Error('deviceIdSaveFailed');
      });
    }
    return data;
  };
}

export type AuthRequestSender = ReturnType<typeof createRequest>;
