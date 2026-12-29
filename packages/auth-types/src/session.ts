export type PlatformId = 1 | 2 | 3;
export type DeviceDetail = { name: string; os_version: string };
export type RequestContext = { platform_id: PlatformId; installation_id?: string };

export type Tokens = { access_token: string; refresh_token: string };
export type SessionMetadata = {
  first_name: string;
  access_expires_at: number;
  session_expires_at: number;
  expires_in: number;
};

// Browser credentials are delivered exclusively in HttpOnly cookies.
export type NativeSession = SessionMetadata & Tokens & { installation_id: string };
export type BrowserSession = SessionMetadata & { success: true; access_token?: never; refresh_token?: never };
export type RefreshResponse = NativeSession | BrowserSession;
export type SuccessResponse = { success: true };

export type AccountSession = {
  id: string;
  platform_id: PlatformId;
  device_name: string | null;
  os_version: string | null;
  created_at: string;
  is_current: boolean;
};

export type SessionAction =
  | { action: 'list' }
  | { action: 'revoke'; session_id: string }
  | { action: 'revoke_others' };

export type SessionsResponse = { sessions: AccountSession[] };
