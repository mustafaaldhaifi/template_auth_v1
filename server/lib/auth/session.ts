import { createHash, randomBytes } from "node:crypto";
import type { LoginInput } from "../../src/app/api/login/schema";
import { ACCESS_SECONDS, createJWT } from "../jwt/jwtms";
import { AuthSessions_T_MS } from "./database/auth_sessions";

const SESSION_SECONDS = 30 * 24 * 60 * 60;

/**
 * Issue login credentials bound to a PostgreSQL session.
 * 1. Generate a refresh token and persist its digest with the device.
 * 2. Sign the access JWT using the database session ID.
 * 3. Revoke the session if signing fails.
 */
export async function issueSession(
  userId: string,
  installationId: string,
  platform: number,
  detail?: LoginInput["device_detail"],
) {
  // STEP 1: Only the client receives the original refresh token.
  const refreshToken = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(refreshToken).digest("hex");
  const id = await AuthSessions_T_MS.create(
    userId, installationId, platform, detail, tokenHash, SESSION_SECONDS,
  );
  if (id === null) return null;

  // STEP 2: Bind the signed token to the stored session and installation.
  try {
    const accessToken = await createJWT(userId, installationId, id);
    return { accessToken, refreshToken, expiresIn: ACCESS_SECONDS, refreshSeconds: SESSION_SECONDS };
  } catch (error) {
    // STEP 3: Avoid leaving an active session when no JWT could be issued.
    await AuthSessions_T_MS.revoke(id);
    throw error;
  }
}
