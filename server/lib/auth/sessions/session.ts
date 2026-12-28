import { SERVER_CONFIG } from "../../config/constants";
import { createHash, randomBytes } from "node:crypto";
import type { DeviceDetail } from "../validate/request";
import { ACCESS_SECONDS, createJWT } from "../jwt/jwtms";
import { AuthSessions_T_MS } from "../database/auth_sessions";
import type { readRefreshToken } from "./read-refresh-token";

/** Expose only the greeting and millisecond deadlines alongside the legacy lifetime in seconds. */
function sessionMetadata(firstName: string, accessExpiry: number, sessionExpiry: number) {
  return {
    first_name: firstName,
    access_expires_at: accessExpiry * 1000,
    session_expires_at: sessionExpiry * 1000,
    expires_in: Math.max(0, accessExpiry - Math.floor(Date.now() / 1000)),
  };
}

/**
 * Issue login credentials bound to a PostgreSQL session.
 * 1. Generate a refresh token and persist its digest with any confirmed restoration in one transaction.
 * 2. Sign the access JWT and return its deadline separately from the session deadline.
 * 3. Revoke the session if signing fails.
 */
export async function issueSession(
  userId: string,
  installationId: string,
  platform: number,
  detail?: DeviceDetail,
  restoreBefore?: string,
) {
  // STEP 1: Only the client receives the original refresh token.
  const refreshToken = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(refreshToken).digest("hex");
  const session = await AuthSessions_T_MS.create(
    userId, installationId, platform, detail, tokenHash, SERVER_CONFIG.session.lifetimeSeconds, restoreBefore,
  );
  if (!session) return null;

  // STEP 2: Bind the signed token to the stored session and installation.
  try {
    const accessExpiresAt = Math.min(Math.floor(Date.now() / 1000) + ACCESS_SECONDS, session.expiresAt);
    const accessToken = await createJWT(userId, installationId, session.id, accessExpiresAt);
    return {
      accessToken, refreshToken, refreshSeconds: SERVER_CONFIG.session.lifetimeSeconds,
      metadata: sessionMetadata(session.firstName, accessExpiresAt, session.expiresAt),
    };
  } catch (error) {
    // STEP 3: Avoid leaving an active session when no JWT could be issued.
    await AuthSessions_T_MS.revoke(session.id);
    throw error;
  }
}

/**
 * Rotate credentials on the existing session without extending its original lifetime.
 * 1. Prepare the new refresh digest and sign a JWT before modifying stored credentials.
 * 2. Atomically replace the old digest only if this session is still eligible.
 * 3. Return credentials only to the request that won the replacement.
 */
export async function rotateSession(
  credentials: Exclude<Awaited<ReturnType<typeof readRefreshToken>>, Response>,
) {
  // STEP 1: Signing failures leave the current refresh token usable.
  const { userId, sessionId, installationId, platform, expiresAt } = credentials;
  const now = Math.floor(Date.now() / 1000);
  const accessExpiry = Math.min(now + ACCESS_SECONDS, expiresAt);
  if (accessExpiry <= now) return null;
  const refreshToken = randomBytes(32).toString("base64url");
  const oldHash = createHash("sha256").update(credentials.refreshToken).digest("hex");
  const newHash = createHash("sha256").update(refreshToken).digest("hex");
  const accessToken = await createJWT(userId, installationId, sessionId, accessExpiry);

  // STEP 2: Reject stale credentials, including concurrent refreshes or revoked sessions.
  if (!await AuthSessions_T_MS.rotateRefresh(oldHash, newHash, sessionId, userId, installationId, platform)) {
    return null;
  }

  // STEP 3: Cookie deadlines remain tied to the unchanged database expiry.
  return {
    accessToken, refreshToken,
    sessionExpiresAt: expiresAt, metadata: sessionMetadata(credentials.firstName, accessExpiry, expiresAt),
  };
}
