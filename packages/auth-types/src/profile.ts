import type { CodeResponse } from './register';
import type { SuccessResponse } from './session';

export type Profile = {
  id: string;
  username?: string | null;
  username_change_after?: string | null;
  first_name: string;
  last_name: string;
  email: string | null;
  // Older deployments omit these fields.
  phone?: string | null;
  has_password?: boolean;
  providers?: string[];
  google_email?: string | null;
};

export type DeletionCredential = { password: string; id_token?: never } | { id_token: string; password?: never };
export type ProfileAction =
  | { action?: 'get' }
  | { action: 'set_username'; username: string }
  | ({ action: 'delete_account' } & DeletionCredential)
  | { action: 'add_phone'; phone: string }
  | { action: 'verify_phone'; phone: string; code_identifier: string; code: string }
  | { action: 'link_google'; id_token: string; password?: never }
  | { action: 'link_google'; id_token: string; password: string };

export type DeleteResponse = SuccessResponse & { restore_before: string | null };
export type GooglePreview = { google_email: string; id?: never };
export type ProfileResponse<T extends ProfileAction> =
  T extends { action: 'set_username' } ? SuccessResponse :
  T extends { action: 'delete_account' } ? DeleteResponse :
  T extends { action: 'add_phone' } ? CodeResponse :
  T extends { action: 'verify_phone' } ? SuccessResponse :
  T extends { action: 'link_google' } ? (T extends { password: string } ? SuccessResponse : GooglePreview) :
  Profile;
