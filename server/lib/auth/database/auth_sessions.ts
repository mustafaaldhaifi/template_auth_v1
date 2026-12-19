import { getDb } from "../../db/neon/db";
import type { LoginInput } from "../../../src/app/api/login/schema";

export class AuthSessions_T_MS {
  /**
   * Create a session and resolve its device in one PostgreSQL statement.
   * 1. Resolve the installation only on its original platform.
   * 2. Store the refresh digest and return the session ID without numeric conversion.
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
    const [row] = await sql`
      -- STEP 1: Preserve existing device details and reject platform mismatches.
      WITH device AS (
        INSERT INTO devices (intallation_id, platform_id, detail)
        VALUES (${installationId}, ${platform}, ${detail ? JSON.stringify(detail) : null}::json)
        ON CONFLICT (intallation_id) DO UPDATE SET intallation_id = EXCLUDED.intallation_id
        WHERE devices.platform_id = EXCLUDED.platform_id
        RETURNING id
      )
      -- STEP 2: Keep bigint IDs in PostgreSQL and expose the session ID as text.
      INSERT INTO auth_sessions (user_id, device_id, token_hash, expires_at)
      SELECT ${userId}, id, ${tokenHash}, now() + ${lifetimeSeconds}::int * interval '1 second'
      FROM device
      RETURNING id::text AS id
    `;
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

  /** Invalidate an undelivered session if JWT signing fails. */
  static async revoke(id: string) {
    const sql = getDb();
    await sql`UPDATE auth_sessions SET revoked_at = now() WHERE id = ${id} AND revoked_at IS NULL`;
  }
}
