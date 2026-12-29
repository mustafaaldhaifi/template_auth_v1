import type { BrowserSession, NativeSession, RequestContext, DeviceDetail } from './session';

type Password = { identifier: string; password: string; provider?: never; id_token?: never };
type Google = { provider: 'google'; id_token: string; identifier?: never; password?: never };
export type Restoration = { restore_before: string } & (Password | Google);

export type LoginFields = { turnstile_token: string } & (
  | (Password & { action?: never; restore_before?: never })
  | (Google & { source: 'login' | 'register'; username?: string; link_password?: string; action?: never; restore_before?: never })
  | (Restoration & { action: 'restore_account'; source?: 'login'; link_password?: never })
);

export type LoginRequest = RequestContext & { device_detail: DeviceDetail } & LoginFields;
// The existing web login payload uses camelCase, unlike the native payload.
export type LoginResponse = NativeSession | (BrowserSession & { installationId: string });
