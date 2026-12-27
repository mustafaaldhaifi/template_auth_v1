import { protectedRequest } from './session';

export type Profile = {
  id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  // NOTE: Older servers omit these fields during a rolling deployment.
  phone?: string | null;
  has_password?: boolean;
  providers?: string[];
};

export async function getProfile(): Promise<Profile> {
  const profile = await protectedRequest('profile');
  if (typeof profile?.id !== 'string' || typeof profile.first_name !== 'string' ||
      typeof profile.last_name !== 'string' || (profile.email !== null && typeof profile.email !== 'string') ||
      (profile.phone != null && typeof profile.phone !== 'string') ||
      (profile.has_password !== undefined && typeof profile.has_password !== 'boolean') ||
      (profile.providers !== undefined && (!Array.isArray(profile.providers) ||
        !profile.providers.every((provider: unknown) => typeof provider === 'string')))) {
    throw new Error('invalidProfileData');
  }
  return profile;
}
