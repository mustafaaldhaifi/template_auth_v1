import { getDb } from "../../db/neon/db";
import type { LoginInput } from "../../../src/app/api/login/schema";

export class AuthSessions_T_MS {
  /**
   * Replace sessions for one user and device in one transaction.
   * 1. Resolve and lock the installation on its original platform.
   * 2. Revoke this user's previous device sessions after acquiring the lock.
   * 3. Insert the replacement, rolling back revocation if insertion fails.
   */
  static async create(
    userId: string,
    installationId: string,
    platform: number,
    detail: LoginInput["device_detail"],
    tokenHash: string,
    lifetimeSeconds: number,
  ): Promise<string | null> {
    const sql = getDb();
    const [, , rows] = await sql.transaction([
      // STEP 1: Hold a device row lock until the transaction finishes.
      sql`
        INSERT INTO devices (intallation_id, platform_id, detail)
        VALUES (${installationId}, ${platform}, ${detail ? JSON.stringify(detail) : null}::json)
        ON CONFLICT (intallation_id) DO UPDATE SET intallation_id = EXCLUDED.intallation_id
        WHERE devices.platform_id = EXCLUDED.platform_id
      `,
      // STEP 2: A new statement sees sessions committed by a preceding login.
      sql`
        UPDATE auth_sessions s SET revoked_at = clock_timestamp()
        FROM devices d
        WHERE s.device_id = d.id AND s.user_id = ${userId}
          AND d.intallation_id = ${installationId} AND d.platform_id = ${platform}
          AND s.revoked_at IS NULL
      `,
      // STEP 3: Start expiry after any lock wait and keep bigint IDs as text.
      sql`
      INSERT INTO auth_sessions (user_id, device_id, token_hash, expires_at)
      SELECT ${userId}, id, ${tokenHash}, clock_timestamp() + ${lifetimeSeconds}::int * interval '1 second'
      FROM devices
      WHERE intallation_id = ${installationId} AND platform_id = ${platform}
      RETURNING id::text AS id
      `,
    ]);
    const [row] = rows;
    return row?.id ?? null;
  }

  /** Check the signed session and its device together for each protected request. */
  static async isActive(id: string, userId: string, installationId: string, platform: number) {
    const sql = getDb();
    const rows = await sql`
      SELECT 1 FROM auth_sessions s
      JOIN devices d ON d.id = s.device_id
      WHERE s.id = ${id} AND s.user_id = ${userId}
        AND d.intallation_id = ${installationId} AND d.platform_id = ${platform}
        AND s.revoked_at IS NULL AND s.expires_at > now()
    `;
    return rows.length === 1;
  }

  /** Read the original expiry only for a live session matching every refresh credential. */
  static async readRefreshSession(
    tokenHash: string, id: string, userId: string, installationId: string, platform: number,
  ): Promise<{ expiresAt: number } | null> {
    const sql = getDb();
    const rows = await sql`
      SELECT floor(extract(epoch FROM s.expires_at)) AS expires_at FROM auth_sessions s
      JOIN devices d ON d.id = s.device_id
      WHERE s.token_hash = ${tokenHash} AND s.id = ${id} AND s.user_id = ${userId}
        AND d.intallation_id = ${installationId} AND d.platform_id = ${platform}
        AND s.revoked_at IS NULL AND s.expires_at > now()
    `;
    return rows.length === 1 ? { expiresAt: Number(rows[0].expires_at) } : null;
  }

  /** Replace the presented digest atomically without changing session identity or expiry. */
  static async rotateRefresh(
    oldHash: string, newHash: string, id: string,
    userId: string, installationId: string, platform: number,
  ): Promise<boolean> {
    const sql = getDb();
    const rows = await sql`
      UPDATE auth_sessions s SET token_hash = ${newHash}
      FROM devices d
      WHERE s.device_id = d.id AND s.id = ${id} AND s.user_id = ${userId}
        AND s.token_hash = ${oldHash} AND s.revoked_at IS NULL
        AND s.expires_at > clock_timestamp()
        AND d.intallation_id = ${installationId} AND d.platform_id = ${platform}
      RETURNING s.id
    `;
    return rows.length === 1;
  }

  /** Revoke a session on logout or signing failure. Repeated calls are harmless. */
  static async revoke(id: string) {
    const sql = getDb();
    await sql`UPDATE auth_sessions SET revoked_at = now() WHERE id = ${id} AND revoked_at IS NULL`;
  }
}
