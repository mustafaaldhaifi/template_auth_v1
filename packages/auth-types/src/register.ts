export type RegisterFields = {
  username?: string;
  first_name: string;
  last_name: string;
  identifier: string;
  password: string;
  turnstile_token: string;
  code_identifier?: string;
};

export type UsernameRegisterFields = Omit<RegisterFields, 'identifier' | 'code_identifier'> & {
  username: string;
  identifier?: never;
  code_identifier?: never;
};

export type CodeAttempt = { identifier: string; code_identifier: string };
export type CodeResponse<Expiry = string> = { code_identifier: string; expire_at: Expiry };
export type IssuedCode<Expiry = string> = CodeResponse<Expiry> & { installation_id?: string };
