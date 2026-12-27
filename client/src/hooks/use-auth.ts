import { createContext, useContext } from 'react';

type AuthState = {
  firstName: string;
  signedIn: (firstName: string) => void;
  signedOut: () => void;
};

export const AuthContext = createContext<AuthState | null>(null);

export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error('Missing authentication provider');
  return auth;
}
