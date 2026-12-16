import { createHash, randomBytes, randomUUID } from "node:crypto";
import { createJWT, ACCESS_SECONDS } from "../jwt/jwtms";
import { getRedis } from "../redis/redis-client";
import { Devices_T_MS } from "./database/devices";

export const SESSION_SECONDS = 30 * 24 * 60 * 60;
const sessionKey = (id: string) => `auth:session:${id}`;
const digest = (token: string) => createHash("sha256").update(token).digest("hex");

type Session = {
  userId: string;
  installationId: string;
  platform: number;
  refreshHash: string;
  expiresAt: number;
};

/**
 * Issue a signed access token and an opaque refresh token for a device.
 * 1. Generate credentials and retain only the refresh digest.
 * 2. Create the session or atomically replace the exact version presented.
 * 3. Return credentials only after Redis confirms the write.
 */
export async function issueSession(
  userId: string, installationId: string, platform: number,
  previous?: { id: string; raw: string; expiresAt: number },
) {
  // STEP 1: Rotation retains the original absolute session deadline.
  const id = previous?.id ?? randomUUID();
  const refreshToken = id + "." + randomBytes(32).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const expiresAt = previous?.expiresAt ?? now + SESSION_SECONDS;
  const session: Session = { userId, installationId, platform, refreshHash: digest(refreshToken), expiresAt };
  const accessExpiry = Math.min(now + ACCESS_SECONDS, expiresAt);
  if (accessExpiry <= now) return null;
  const accessToken = await createJWT(userId, installationId, id, accessExpiry);

  // STEP 2: Only one concurrent refresh can replace the stored digest.
  const redis = await getRedis();
  const key = sessionKey(id);
  const raw = JSON.stringify(session);
  if (previous) {
    const rotated = await redis.eval(
      `if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
       redis.call('SET', KEYS[1], ARGV[2], 'KEEPTTL')
       return 1`,
      { keys: [key], arguments: [previous.raw, raw] },
    );
    if (rotated !== 1) return null;
  } else if (!await redis.set(key, raw, { NX: true, EXAT: expiresAt })) {
    throw new Error("Session creation failed");
  }

  // STEP 3: Expose lifetimes without returning stored session metadata.
  return { accessToken, refreshToken, expiresIn: accessExpiry - now, refreshSeconds: expiresAt - now };
}

/**
 * Refresh credentials for the original device only.
 * 1. Locate the session using the validated token prefix.
 * 2. Verify the credential, device, and platform before rotating it.
 */
export async function refreshSession(
  { id, token }: { id: string; token: string },
  installationId: string,
  platform: number,
) {
  // STEP 1: The refresh schema has already separated the session ID from the secret.
  const raw = await (await getRedis()).get(sessionKey(id));
  if (!raw) return null;

  // STEP 2: A deleted installation cannot renew its credentials.
  const session: Session = JSON.parse(raw);
  if (session.refreshHash !== digest(token) || session.installationId !== installationId ||
      session.platform !== platform || await Devices_T_MS.read(installationId) === null) return null;
  return issueSession(session.userId, installationId, platform, { id, raw, expiresAt: session.expiresAt });
}

export async function isSessionActive(id: string, userId: string, installationId: string, platform: unknown) {
  const raw = await (await getRedis()).get(sessionKey(id));
  if (!raw) return false;
  const session: Session = JSON.parse(raw);
  return session.userId === userId && session.installationId === installationId &&
    session.platform === platform && session.expiresAt * 1000 > Date.now();
}
