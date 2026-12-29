import type { AccountSession, DeletionCredential, Profile, SessionAction } from '@mustafaaldhaifi/auth-types';
import { readAttempt, type Attempt } from './attempt';
import { restoreTime } from './request';
import type { SessionManager } from './session';

function validSession(row: AccountSession) {
  return typeof row?.id === 'string' && /^[1-9]\d*$/.test(row.id) &&
    [1, 2, 3].includes(row.platform_id) && typeof row.is_current === 'boolean' &&
    (row.device_name === null || typeof row.device_name === 'string') &&
    (row.os_version === null || typeof row.os_version === 'string') &&
    typeof row.created_at === 'string' && Number.isFinite(Date.parse(row.created_at));
}

export function createProfile({ protectedRequest }: SessionManager) {
  async function getProfile(): Promise<Profile> {
    const profile = await protectedRequest('profile', {});
    if (typeof profile?.id !== 'string' || typeof profile.first_name !== 'string' ||
        typeof profile.last_name !== 'string' || (profile.email !== null && typeof profile.email !== 'string') ||
        (profile.username != null && typeof profile.username !== 'string') ||
        (profile.username_change_after != null && !Number.isFinite(Date.parse(profile.username_change_after))) ||
        (profile.phone != null && typeof profile.phone !== 'string') ||
        (profile.google_email != null && typeof profile.google_email !== 'string') ||
        (profile.has_password !== undefined && typeof profile.has_password !== 'boolean') ||
        (profile.providers !== undefined && (!Array.isArray(profile.providers) ||
          !profile.providers.every((provider: unknown) => typeof provider === 'string')))) {
      throw new Error('invalidProfileData');
    }
    return profile;
  }

  async function setUsername(username: string) {
    const data = await protectedRequest('profile', { action: 'set_username', username });
    if (data?.success !== true) throw new Error('requestFailed');
  }

  async function deleteAccount(credential: DeletionCredential) {
    const data = await protectedRequest('profile', { action: 'delete_account', ...credential });
    if (data?.success !== true) throw new Error('requestFailed');
    return Number.isFinite(restoreTime(data.restore_before))
      ? data.restore_before : null;
  }

  async function requestProfilePhone(phone: string) {
    const data = await protectedRequest('profile', { action: 'add_phone', phone });
    return readAttempt(phone, data);
  }

  async function verifyProfilePhone(attempt: Attempt, code: string) {
    const data = await protectedRequest('profile', {
      action: 'verify_phone', phone: attempt.identifier, code_identifier: attempt.code_identifier, code,
    });
    if (data?.success !== true) throw new Error('invalidVerificationResponse');
  }

  async function previewGoogleLink(idToken: string): Promise<string> {
    const data = await protectedRequest('profile', { action: 'link_google', id_token: idToken });
    if (!data?.google_email || typeof data.google_email !== 'string' || data.id) throw new Error('googleFailed');
    return data.google_email;
  }

  async function confirmGoogleLink(idToken: string, password: string) {
    const data = await protectedRequest('profile', { action: 'link_google', id_token: idToken, password });
    if (data?.success !== true) throw new Error('googleFailed');
  }

  async function manageSessions(action: SessionAction): Promise<AccountSession[]> {
    const data = await protectedRequest('sessions', action);
    if (!Array.isArray(data?.sessions) || !data.sessions.every(validSession) ||
        data.sessions.filter((row: AccountSession) => row.is_current).length !== 1) {
      throw new Error('invalidSessionsData');
    }
    return data.sessions;
  }

  return {
    getProfile, setUsername, deleteAccount, requestProfilePhone, verifyProfilePhone,
    previewGoogleLink, confirmGoogleLink, manageSessions,
  };
}
