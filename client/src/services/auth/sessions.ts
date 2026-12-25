import { protectedRequest } from './session';

export type AccountSession = {
  id: string;
  platform_id: 1 | 2 | 3;
  device_name: string | null;
  os_version: string | null;
  created_at: string;
  is_current: boolean;
};

export type SessionAction =
  | { action: 'list' }
  | { action: 'revoke'; session_id: string }
  | { action: 'revoke_others' };

function validSession(row: AccountSession) {
  return typeof row?.id === 'string' && /^[1-9]\d*$/.test(row.id) &&
    [1, 2, 3].includes(row.platform_id) && typeof row.is_current === 'boolean' &&
    (row.device_name === null || typeof row.device_name === 'string') &&
    (row.os_version === null || typeof row.os_version === 'string') &&
    typeof row.created_at === 'string' && Number.isFinite(Date.parse(row.created_at));
}

export async function manageSessions(action: SessionAction): Promise<AccountSession[]> {
  const data = await protectedRequest('sessions', action);
  if (!Array.isArray(data?.sessions) || !data.sessions.every(validSession) ||
      data.sessions.filter((row: AccountSession) => row.is_current).length !== 1) {
    throw new Error('تعذّر قراءة بيانات الجلسات.');
  }
  return data.sessions;
}
