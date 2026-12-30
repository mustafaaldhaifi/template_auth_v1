import { AUTH_ERRORS } from './errors';
import type { LoginFields, LoginRequest, LoginResponse } from './login';
import type { ProfileAction, ProfileResponse } from './profile';
import type { CodeAttempt, CodeResponse, IssuedCode, RegisterFields, UsernameRegisterFields } from './register';
import type { DeviceDetail, RefreshResponse, RequestContext, SessionAction, SessionsResponse, SuccessResponse } from './session';

export { AUTH_ERRORS };
export type AuthConfigResponse = { features: import('@mustafaaldhaifi/auth-config').AuthFeatures };
export type * from './login';
export type * from './profile';
export type * from './register';
export type * from './session';

export type AuthErrorCode = (typeof AUTH_ERRORS)[keyof typeof AUTH_ERRORS];
export type AuthErrorResponse = {
  code: AuthErrorCode;
  message?: string;
  errors?: string[];
  retry_after?: number;
  email?: string;
  restore_before?: string;
};

// Fields supplied by the caller before the transport adds the installation context.
export type AuthFields = {
  login: LoginFields;
  register: RegisterFields | UsernameRegisterFields;
  'resend-code': CodeAttempt & { turnstile_token: string };
  'verify-code': CodeAttempt & { code: string };
  'forgot-password': { identifier: string; turnstile_token: string };
  'reset-password': CodeAttempt & { code: string; new_password: string };
  'refresh-token': { refresh_token?: string };
  logout: Record<string, never>;
  profile: ProfileAction;
  sessions: SessionAction;
};

export type AuthAction = keyof AuthFields;
export type AuthRequest<A extends AuthAction> =
  A extends 'login' ? LoginRequest :
  A extends 'logout' ? RequestContext :
  A extends 'register' | 'forgot-password' ? RequestContext & { device_detail: DeviceDetail } & AuthFields[A] :
  RequestContext & AuthFields[A];

export type AuthResponse<A extends AuthAction, F extends AuthFields[A] = AuthFields[A]> =
  A extends 'login' ? LoginResponse :
  A extends 'refresh-token' ? RefreshResponse :
  A extends 'register' ? F extends UsernameRegisterFields ? LoginResponse : IssuedCode :
  A extends 'forgot-password' ? IssuedCode :
  A extends 'resend-code' ? CodeResponse :
  A extends 'sessions' ? SessionsResponse :
  A extends 'profile' ? ProfileResponse<Extract<F, ProfileAction>> :
  SuccessResponse;
