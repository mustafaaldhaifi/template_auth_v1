import { restoreTime } from './request';
import { protectedRequest } from './session';
import { readAttempt, type Attempt } from './attempt';

export type Profile = {
  id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  // NOTE: Older servers omit these fields during a rolling deployment.
  phone?: string | null;
  has_password?: boolean;
  providers?: string[];
  google_email?: string | null;
};

export async function getProfile(): Promise<Profile> {
  const profile = await protectedRequest('profile');
  if (typeof profile?.id !== 'string' || typeof profile.first_name !== 'string' ||
      typeof profile.last_name !== 'string' || (profile.email !== null && typeof profile.email !== 'string') ||
      (profile.phone != null && typeof profile.phone !== 'string') ||
      (profile.google_email != null && typeof profile.google_email !== 'string') ||
      (profile.has_password !== undefined && typeof profile.has_password !== 'boolean') ||
      (profile.providers !== undefined && (!Array.isArray(profile.providers) ||
        !profile.providers.every((provider: unknown) => typeof provider === 'string')))) {
    throw new Error('invalidProfileData');
  }
  return profile;
}

export async function deleteAccount(credential: { password: string } | { id_token: string }) {
  const data = await protectedRequest('profile', { action: 'delete_account', ...credential });
  if (data?.success !== true) throw new Error('requestFailed');
  return Number.isFinite(restoreTime(data.restore_before))
    ? data.restore_before : null;
}

export async function requestProfilePhone(phone: string) {
  const data = await protectedRequest('profile', { action: 'add_phone', phone });
  return readAttempt(phone, data);
}

export async function verifyProfilePhone(attempt: Attempt, code: string) {
  const data = await protectedRequest('profile', {
    action: 'verify_phone', phone: attempt.identifier, code_identifier: attempt.code_identifier, code,
  });
  if (data?.success !== true) throw new Error('invalidVerificationResponse');
}

export async function previewGoogleLink(idToken: string): Promise<string> {
  const data = await protectedRequest('profile', { action: 'link_google', id_token: idToken });
  if (!data?.google_email || typeof data.google_email !== 'string' || data.id) throw new Error('googleFailed');
  return data.google_email;
}

export async function confirmGoogleLink(idToken: string, password: string) {
  const data = await protectedRequest('profile', { action: 'link_google', id_token: idToken, password });
  if (data?.success !== true) throw new Error('googleFailed');
}
