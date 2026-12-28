import { SERVER_CONFIG } from "../../config/constants";
import { and, desc, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/neon-http";
import { boolean, integer, json, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { getDb } from "../../db/neon/db";

type SentCodePayload = Record<string, unknown> | null;

export const sentCodes = pgTable("sent_codes", {
  id: uuid("id").primaryKey(),
  hash_code: text("hash_code").notNull(),
  expire_after: timestamp("expire_after").notNull(),
  used: boolean("used").notNull().default(false),
  identifier: text("identifier").notNull(),
  device_id: integer("device_id").notNull(),
  type: text("type").notNull(),
  updated_at: timestamp("updated_at").notNull().defaultNow(),
  created_at: timestamp("created_at").notNull().defaultNow(),
  payload: json("payload").$type<SentCodePayload>(),
});

export type SentCodeRow = typeof sentCodes.$inferSelect;

export class SentCodes_T_MS {
  /**
   * Replaces active codes in one transaction.
   * 1. Lock the device and any existing account before replacing its codes.
   * 2. Expire outstanding codes for this recipient, device, and purpose.
   * 3. Issue signup codes freely but skip account-bound codes if deletion won the lock.
   */
  static async replaceActive(input: {
    id: string;
    hash_code: string;
    identifier: string;
    device_id: number;
    type: string;
    payload?: SentCodePayload;
    expire_after: Date;
  }) {
    const { id, hash_code, identifier, device_id, type, payload, expire_after } = input;

    const client = getDb();
    const owner = type === "signup" ? null : payload?.user_id;
    if (type !== "signup" && (!owner || typeof owner !== "string")) return null;
    const results = await client.transaction([
      // STEP 1: Use the same device-then-user lock order as session creation.
      client`SELECT id FROM devices WHERE id = ${device_id} FOR UPDATE`,
      ...(owner ? [client`SELECT id FROM users WHERE id = ${owner} FOR UPDATE`] : []),
      // STEP 2: Leave historical and consumed codes untouched.
      client`
        UPDATE sent_codes SET expire_after = clock_timestamp() AT TIME ZONE 'UTC'
        WHERE identifier = ${identifier} AND device_id = ${device_id} AND type = ${type}
          AND NOT used AND expire_after > (clock_timestamp() AT TIME ZONE 'UTC')
      `,
      // STEP 3: Recheck eligibility after waiting for concurrent deletion.
      client`
        INSERT INTO sent_codes (id, hash_code, identifier, device_id, type, payload, expire_after, created_at, updated_at)
        SELECT ${id}, ${hash_code}, ${identifier}, ${device_id}, ${type}, ${JSON.stringify(payload ?? null)}::json,
                ${expire_after.toISOString()}::timestamp, statement_timestamp() AT TIME ZONE 'UTC',
                statement_timestamp() AT TIME ZONE 'UTC'
        ${owner ? client`WHERE EXISTS (SELECT 1 FROM users WHERE id = ${owner} AND deletion_requested_at IS NULL)` : client``}
        RETURNING id
      `,
    ]);
    return results.at(-1)?.length ? { id, hash_code, expire_after } : null;
  }

  /** Reads a sent code matching its ID, identifier, type, and device. */
  static async read(input: { id: string; identifier: string; type: string; device_id: number }): Promise<SentCodeRow | null> {
    const { id, identifier, type, device_id } = input;
    const db = drizzle({ client: getDb() });
    const [row] = await db
      .select()
      .from(sentCodes)
      .where(and(eq(sentCodes.id, id), eq(sentCodes.identifier, identifier), eq(sentCodes.device_id, device_id), eq(sentCodes.type, type)))
      .limit(1);
    return row ?? null;
  }

  /** Reads the newest sent code for an identifier, device, and type. */
  static async readLatest(identifier: string, deviceId: number, type: string): Promise<SentCodeRow | null> {
    const db = drizzle({ client: getDb() });
    const [row] = await db
      .select()
      .from(sentCodes)
      .where(and(eq(sentCodes.identifier, identifier), eq(sentCodes.device_id, deviceId), eq(sentCodes.type, type)))
      .orderBy(desc(sql`COALESCE(${sentCodes.updated_at}, ${sentCodes.created_at})`), desc(sentCodes.id))
      .limit(1);
    return row ?? null;
  }

  /**
   * Renew the latest unused signup without extending its original lifetime.
   * 1. Serialize with registration on the same device.
   * 2. Recheck the attempt and rotate its code only if the snapshot still matches.
   * 3. Return the stored expiry or null if the attempt is no longer eligible.
   */
  static async renewSignup(record: SentCodeRow, hashCode: string) {
    const client = getDb();
    const [, rows] = await client.transaction([
      // STEP 1: Use the same device lock as replaceActive before selecting the latest row.
      client`SELECT id FROM devices WHERE id = ${record.device_id} FOR UPDATE`,
      // STEP 2: Compare the old hash to prevent overlapping resends from both winning.
      client`
        UPDATE sent_codes SET hash_code = ${hashCode},
          expire_after = (statement_timestamp() AT TIME ZONE 'UTC') + ${SERVER_CONFIG.verification.expirationMinutes}::int * interval '1 minute',
          updated_at = statement_timestamp() AT TIME ZONE 'UTC'
        WHERE id = ${record.id} AND NOT used AND hash_code = ${record.hash_code}
          AND payload::jsonb = ${JSON.stringify(record.payload)}::jsonb
          AND created_at > (statement_timestamp() AT TIME ZONE 'UTC') - ${SERVER_CONFIG.verification.signupLifetimeHours}::int * interval '1 hour'
          AND NOT EXISTS (SELECT 1 FROM user_emails WHERE email = ${record.identifier})
          AND NOT EXISTS (SELECT 1 FROM user_phones WHERE phone = ${record.identifier})
          AND id = (
            SELECT id FROM sent_codes
            WHERE identifier = ${record.identifier} AND device_id = ${record.device_id} AND type = 'signup'
            ORDER BY COALESCE(updated_at, created_at) DESC, id DESC LIMIT 1
          )
        RETURNING EXTRACT(EPOCH FROM expire_after) * 1000 AS expiry_ms
      `,
    ]);
    // STEP 3: Convert the UTC timestamp without relying on the server timezone.
    if (!rows.length) return null;
    return { id: record.id, hash_code: hashCode, expire_after: new Date(Number(rows[0].expiry_ms)) };
  }

  /** Expire a failed delivery only while its hash is still current. */
  static async expire(id: string, hashCode: string): Promise<void> {
    const db = drizzle({ client: getDb() });
    await db
      .update(sentCodes)
      .set({ expire_after: sql`now() AT TIME ZONE 'UTC'` })
      .where(and(eq(sentCodes.id, id), eq(sentCodes.hash_code, hashCode), eq(sentCodes.used, false)));
  }
}
