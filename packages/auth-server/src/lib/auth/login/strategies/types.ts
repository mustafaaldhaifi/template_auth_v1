import type { LoginInput } from "../schemas";

export type PasswordInput = Extract<LoginInput, { provider?: undefined }>;
export type GoogleInput = Extract<LoginInput, { provider: "google" }>;

export type AuthenticatedUser = { id: string; disabled: boolean };
export type AuthenticationResult = AuthenticatedUser | Response | null;
export type AuthStrategy<TCredentials extends LoginInput> = (
  credentials: TCredentials,
) => Promise<AuthenticationResult>;
