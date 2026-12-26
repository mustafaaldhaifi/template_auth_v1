import { createContext, useContext } from 'react';
import type { Profile } from '@/services/auth/profile';

type AuthState = {
  initialProfile: Profile | null;
  signedIn: () => void;
  signedOut: () => void;
};

export const AuthContext = createContext<AuthState | null>(null);

export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error('Missing authentication provider');
  return auth;
}
