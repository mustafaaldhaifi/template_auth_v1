import type { DeviceDetail } from "@mustafaaldhaifi/auth-types";

export type Contact = { type: "email" | "phone"; value: string };
export type SignupPayload = { username?: string; first_name: string; last_name: string; password_hash: string };
export type RecoveryAttempt = { id: string; user_id: string; identifier: string; device_id: number; hash_code: string };

export interface CodeSender {
  send(identifier: string, code: string, purpose?: "signup" | "recovery"): Promise<void>;
}

type ActiveCode = { id: string; hash_code: string; expire_after: Date };
type CodeLookup = { id: string; identifier: string; device_id: number; type: string };
export type SentCodeRow = ActiveCode & CodeLookup & {
  used: boolean;
  updated_at: Date;
  created_at: Date;
  payload: Record<string, unknown> | null;
};

export interface CodeDependencies {
  devices: {
    read(installationId: string): Promise<number | null>;
    getOrCreate(installationId: string, platform: number, detail?: DeviceDetail): Promise<number>;
  };
  codes: {
    read(input: CodeLookup): Promise<SentCodeRow | null>;
    readLatest(identifier: string, deviceId: number, type: string): Promise<SentCodeRow | null>;
    replaceActive(input: ActiveCode & CodeLookup & { payload?: SentCodeRow["payload"] }): Promise<ActiveCode | null>;
    // Compare against the supplied snapshot so a concurrent resend cannot be overwritten.
    renewSignup(record: SentCodeRow, hashCode: string): Promise<ActiveCode | null>;
    expire(id: string, hashCode: string): Promise<void>;
  };
  expirationMinutes: number;
  getCodeSender(channel: Contact["type"]): CodeSender | undefined;
}

export type RefreshCredentials = {
  refreshToken: string;
  installationId: string;
  platform: number;
  userId: string;
  sessionId: string;
  expiresAt: number;
  firstName: string;
};

export type NewPasswordAccount = {
  username: string;
  firstName: string;
  lastName: string;
  passwordHash: string;
};

export interface SessionDependencies {
  sessions: {
    create(
      userId: string, installationId: string, platform: number, detail: DeviceDetail | undefined,
      tokenHash: string, lifetimeSeconds: number, restoreBefore?: string, newAccount?: NewPasswordAccount,
    ): Promise<{ id: string; expiresAt: number; firstName: string } | null>;
    revoke(id: string): Promise<unknown>;
    // Replace the digest only if the supplied session and previous digest are still active.
    rotateRefresh(
      oldHash: string, newHash: string, id: string, userId: string, installationId: string, platform: number,
    ): Promise<boolean>;
  };
  signAccessToken(userId: string, installationId: string, sessionId: string, expiresAt: number): Promise<string>;
  accessSeconds: number;
  lifetimeSeconds: number;
}
