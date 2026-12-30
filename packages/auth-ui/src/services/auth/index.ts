import { publicAuth } from '../../public-auth';
import { createAuthClient, type AuthStorage } from '@mustafaaldhaifi/auth-client';
import { AUTH_ERRORS, type AuthErrorCode } from '@mustafaaldhaifi/auth-types';
import * as Device from 'expo-device';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import type { TranslationKey } from '../../constants/en';

export { ApiError, SessionEnded, codeLifetimeMinutes, restoreTime, verificationTimes } from '@mustafaaldhaifi/auth-client';
export type { Attempt, Signup, UsernameSignup } from '@mustafaaldhaifi/auth-client';
export type { AccountSession, Profile, Restoration, SessionAction } from '@mustafaaldhaifi/auth-types';

const messages: Partial<Record<AuthErrorCode, TranslationKey>> = {
  [AUTH_ERRORS.USERNAME_INVALID]: 'invalidUsername',
  [AUTH_ERRORS.USERNAME_REQUIRED]: 'usernameRequired',
  [AUTH_ERRORS.USERNAME_TAKEN]: 'usernameTaken',
  [AUTH_ERRORS.USERNAME_COOLDOWN]: 'usernameCooldown',
  [AUTH_ERRORS.FEATURE_DISABLED]: 'featureDisabled',
  [AUTH_ERRORS.ACCOUNT_DISABLED]: 'accountDisabled',
  [AUTH_ERRORS.GOOGLE_LINK_REQUIRED]: 'googleLinkPrompt',
  [AUTH_ERRORS.GOOGLE_INVALID]: 'googleFailed',
  [AUTH_ERRORS.GOOGLE_CONFLICT]: 'googleConflict',
  [AUTH_ERRORS.GOOGLE_UNAVAILABLE]: 'googleUnavailable',
  [AUTH_ERRORS.TURNSTILE_REQUIRED]: 'securityCheckRequired',
  [AUTH_ERRORS.TURNSTILE_INVALID]: 'securityCheckFailed',
  [AUTH_ERRORS.TURNSTILE_UNAVAILABLE]: 'securityCheckUnavailable',
  [AUTH_ERRORS.REGISTRATION_RATE_LIMITED]: 'registrationRateLimited',
  [AUTH_ERRORS.LOGIN_RATE_LIMITED]: 'loginRateLimited',
  [AUTH_ERRORS.LOGIN_VALUE_LIMITED]: 'loginRateLimited',
  [AUTH_ERRORS.AUTH_INVALID_CREDENTIALS]: 'invalidCredentials',
  [AUTH_ERRORS.SYSTEM_LOGIN_UNAVAILABLE]: 'signInUnavailable',
  [AUTH_ERRORS.SYSTEM_SESSION_UNAVAILABLE]: 'sessionsUnavailable',
  [AUTH_ERRORS.AUTH_ORIGIN_REJECTED]: 'invalidOrigin',
  [AUTH_ERRORS.VALIDATION_FAILED]: 'invalidInput',
  [AUTH_ERRORS.VALIDATION_INVALID_PLATFORM]: 'unsupportedPlatform',
  [AUTH_ERRORS.DEVICE_NOT_REGISTERED]: 'deviceNotFound',
  [AUTH_ERRORS.DEVICE_INSTALLATION_REQUIRED]: 'missingDeviceId',
  [AUTH_ERRORS.DEVICE_INSTALLATION_INVALID]: 'invalidDeviceId',
  [AUTH_ERRORS.USER_PHONE_REGISTERED]: 'accountAlreadyRegistered',
  [AUTH_ERRORS.USER_EMAIL_REGISTERED]: 'emailAlreadyRegistered',
  [AUTH_ERRORS.USER_ALREADY_REGISTERED]: 'accountAlreadyRegistered',
  [AUTH_ERRORS.RECOVERY_COOLDOWN]: 'resendCooldown',
  [AUTH_ERRORS.VERIFICATION_CODE_INVALID]: 'invalidOrExpiredCode',
  [AUTH_ERRORS.VERIFICATION_ATTEMPT_INVALID]: 'invalidRegistration',
  [AUTH_ERRORS.VERIFICATION_DELIVERY_FAILED]: 'codeSendFailed',
  [AUTH_ERRORS.SYSTEM_INTERNAL_ERROR]: 'serverError',
};

const web = Platform.OS === 'web';
// NOTE: Defer browser storage access until after static rendering.
const storage: AuthStorage = web ? {
  getItem: async key => localStorage.getItem(key),
  setItem: async (key, value) => localStorage.setItem(key, value),
  removeItem: async key => localStorage.removeItem(key),
} : {
  getItem: SecureStore.getItemAsync,
  setItem: SecureStore.setItemAsync,
  removeItem: SecureStore.deleteItemAsync,
};

export const {
  getAuthConfig, protectedRequest, login, loginWithGoogle, restoreAccount, logout, readSession, clearSession, manageSessions,
  register, registerUsername, resendCode, verifyCode, saveAttempt, restoreAttempt, requestRecovery, resetPassword,
  getProfile, setUsername, deleteAccount, requestProfilePhone, verifyProfilePhone, previewGoogleLink, confirmGoogleLink,
} = createAuthClient({
  origin: publicAuth.API_URL,
  platform: web ? 3 : Platform.OS === 'android' ? 1 : 2,
  allowHttpInDevelopment: __DEV__,
  storage,
  errorMessages: messages,
  deviceDetail: () => ({
    name: (Device.modelName || (web ? 'Web' : Platform.OS)).slice(0, 100),
    os_version: ([Device.osName, Device.osVersion].filter(Boolean).join(' ') || Platform.OS).slice(0, 50),
  }),
});
