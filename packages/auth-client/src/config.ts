import { AUTH_FEATURES, createAuthConfig, type AuthFeatures } from '@mustafaaldhaifi/auth-config';
import type { AuthConfigResponse } from '@mustafaaldhaifi/auth-types';
import type { AuthClientOptions } from './options';
import { validateOrigin } from './request';

function parse(value: unknown): AuthFeatures {
  const features = (value as Partial<AuthConfigResponse> | null)?.features;
  if (!features || !Object.keys(AUTH_FEATURES).every(key => Object.hasOwn(features, key))) {
    throw new Error('invalidAuthConfig');
  }
  return createAuthConfig(features).AUTH_FEATURES;
}

export function createConfigReader(options: AuthClientOptions) {
  let pending: Promise<AuthFeatures | null> | undefined;
  let last: AuthFeatures | undefined;

  /**
   * Refresh deployment policy without sending session or installation data.
   * 1. Scope storage to the complete origin using SecureStore-safe characters.
   * 2. Prefer a validated network response and persist it best-effort.
   * 3. Recover from transient errors using only previously validated settings.
   */
  async function refresh() {
    // STEP 1: Keep staging, production and development ports separate.
    const origin = validateOrigin(options);
    const key = 'auth_config_v1.' + Array.from(origin, c => c.charCodeAt(0).toString(16)).join('_');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    let missing = false;
    try {
      // STEP 2: A missing route identifies legacy servers on first use.
      const response = await (options.fetch ?? globalThis.fetch)((options.platform === 3 ? '' : origin) + '/api/auth-config', {
        method: 'GET', credentials: 'omit', signal: controller.signal,
      });
      if (response.ok) {
        last = parse(await response.json());
        await options.storage.setItem(key, JSON.stringify({ features: last })).catch(() => {});
        return last;
      }
      missing = response.status === 404;
    } catch {
      // Invalid JSON, invalid policy and network errors all use the same fallback.
    } finally {
      clearTimeout(timer);
    }
    // STEP 3: Do not downgrade a known server to legacy defaults on a transient 404.
    if (last) return last;
    const saved = await options.storage.getItem(key).catch(() => null);
    if (saved) {
      last = parse(JSON.parse(saved));
      return last;
    }
    if (missing) return null;
    throw new Error('configUnavailable');
  }

  return function getAuthConfig() {
    return pending ??= refresh().finally(() => { pending = undefined; });
  };
}
