import type { LoginInput } from "../../../../src/app/api/login/schema";

export type PasswordInput = Extract<LoginInput, { provider?: undefined }>;
export type GoogleInput = Extract<LoginInput, { provider: "google" }>;

export type AuthenticatedUser = { id: string; disabled: boolean };
export type AuthenticationResult = AuthenticatedUser | Response | null;
export type AuthStrategy<TCredentials extends LoginInput> = (
  credentials: TCredentials,
) => Promise<AuthenticationResult>;
