import type { AuthErrorCode, DeviceDetail, PlatformId } from '@mustafaaldhaifi/auth-types';

// Native storage must protect the token pair. Web storage receives metadata only.
export interface AuthStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export interface AuthClientOptions {
  origin: string | undefined;
  platform: PlatformId;
  storage: AuthStorage;
  deviceDetail: () => DeviceDetail;
  allowHttpInDevelopment?: boolean;
  fetch?: typeof fetch;
  errorMessages?: Partial<Record<AuthErrorCode, string>>;
}
