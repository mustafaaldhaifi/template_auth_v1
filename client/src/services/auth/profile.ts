import { protectedRequest } from './session';

export type Profile = { id: string; first_name: string; last_name: string; email: string | null };

export async function getProfile(): Promise<Profile> {
  const profile = await protectedRequest('profile');
  if (typeof profile?.id !== 'string' || typeof profile.first_name !== 'string' ||
      typeof profile.last_name !== 'string' || (profile.email !== null && typeof profile.email !== 'string')) {
    throw new Error('تعذّر قراءة بيانات الملف الشخصي.');
  }
  return profile;
}
