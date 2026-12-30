import type { DeviceDetail, SessionMetadata } from "@mustafaaldhaifi/auth-types";
import { createHash, randomBytes } from "node:crypto";
import type { NewPasswordAccount, RefreshCredentials, SessionDependencies } from "./ports";

/** Expose only the greeting and millisecond deadlines alongside the legacy lifetime in seconds. */
function sessionMetadata(firstName: string, accessExpiry: number, sessionExpiry: number): SessionMetadata {
  return {
    first_name: firstName,
    access_expires_at: accessExpiry * 1000,
    session_expires_at: sessionExpiry * 1000,
    expires_in: Math.max(0, accessExpiry - Math.floor(Date.now() / 1000)),
  };
}

export function createSessions({ sessions, signAccessToken, accessSeconds, lifetimeSeconds }: SessionDependencies) {
  /**
   * Issue login credentials bound to a PostgreSQL session.
   * 1. Generate a refresh token and persist its digest with optional signup or restoration in one transaction.
   * 2. Sign the access JWT and return its deadline separately from the session deadline.
   * 3. Revoke the session if signing fails.
   */
  async function issueSession(
    userId: string,
    installationId: string,
    platform: number,
    detail?: DeviceDetail,
    restoreBefore?: string,
    newAccount?: NewPasswordAccount,
  ) {
    // STEP 1: Only the client receives the original refresh token.
    const refreshToken = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(refreshToken).digest("hex");
    const session = await sessions.create(
      userId, installationId, platform, detail, tokenHash, lifetimeSeconds, restoreBefore, newAccount,
    );
    if (!session) return null;

    // STEP 2: Bind the signed token to the stored session and installation.
    try {
      const accessExpiresAt = Math.min(Math.floor(Date.now() / 1000) + accessSeconds, session.expiresAt);
      const accessToken = await signAccessToken(userId, installationId, session.id, accessExpiresAt);
      return {
        accessToken, refreshToken, refreshSeconds: lifetimeSeconds,
        metadata: sessionMetadata(session.firstName, accessExpiresAt, session.expiresAt),
      };
    } catch (error) {
      // STEP 3: Avoid leaving an active session when no JWT could be issued.
      await sessions.revoke(session.id);
      throw error;
    }
  }

  /**
   * Rotate credentials on the existing session without extending its original lifetime.
   * 1. Prepare the new refresh digest and sign a JWT before modifying stored credentials.
   * 2. Atomically replace the old digest only if this session is still eligible.
   * 3. Return credentials only to the request that won the replacement.
   */
  async function rotateSession(
    credentials: RefreshCredentials,
  ) {
    // STEP 1: Signing failures leave the current refresh token usable.
    const { userId, sessionId, installationId, platform, expiresAt } = credentials;
    const now = Math.floor(Date.now() / 1000);
    const accessExpiry = Math.min(now + accessSeconds, expiresAt);
    if (accessExpiry <= now) return null;
    const refreshToken = randomBytes(32).toString("base64url");
    const oldHash = createHash("sha256").update(credentials.refreshToken).digest("hex");
    const newHash = createHash("sha256").update(refreshToken).digest("hex");
    const accessToken = await signAccessToken(userId, installationId, sessionId, accessExpiry);

    // STEP 2: Reject stale credentials, including concurrent refreshes or revoked sessions.
    if (!await sessions.rotateRefresh(oldHash, newHash, sessionId, userId, installationId, platform)) {
      return null;
    }

    // STEP 3: Cookie deadlines remain tied to the unchanged database expiry.
    return {
      accessToken, refreshToken,
      sessionExpiresAt: expiresAt, metadata: sessionMetadata(credentials.firstName, accessExpiry, expiresAt),
    };
  }

  return { issueSession, rotateSession };
}
