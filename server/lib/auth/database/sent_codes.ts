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
   * 1. Lock the device to serialize issuance even when no code exists yet.
   * 2. Expire outstanding codes for this recipient, device, and purpose.
   * 3. Insert the replacement, rolling back expiration if insertion fails.
   */
  static async replaceActive(input: {
    id: string;
    hash_code: string;
    identifier: string;
    device_id: number;
    type: string;
    payload?: SentCodePayload;
    expire_after: Date;
  }): Promise<{ id: string; expire_after: Date }> {
    const { id, hash_code, identifier, device_id, type, payload, expire_after } = input;

    const client = getDb();
    await client.transaction([
      // STEP 1: Acquire the lock before the next statement takes its snapshot.
      client`SELECT id FROM devices WHERE id = ${device_id} FOR UPDATE`,
      // STEP 2: Leave historical and consumed codes untouched.
      client`
        UPDATE sent_codes SET expire_after = clock_timestamp() AT TIME ZONE 'UTC'
        WHERE identifier = ${identifier} AND device_id = ${device_id} AND type = ${type}
          AND NOT used AND expire_after > (clock_timestamp() AT TIME ZONE 'UTC')
      `,
      // STEP 3: Use the time after lock acquisition for readLatest ordering.
      client`
        INSERT INTO sent_codes (id, hash_code, identifier, device_id, type, payload, expire_after, created_at, updated_at)
        VALUES (${id}, ${hash_code}, ${identifier}, ${device_id}, ${type}, ${JSON.stringify(payload ?? null)}::json,
                ${expire_after.toISOString()}::timestamp, statement_timestamp() AT TIME ZONE 'UTC',
                statement_timestamp() AT TIME ZONE 'UTC')
      `,
    ]);
    return { id, expire_after };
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

  /** Updates a sent code's hash and expiry by ID; returns whether a row was found. */
  static async update(id: string, hashCode: string): Promise<boolean> {
    const db = drizzle({ client: getDb() });
    const [row] = await db
      .update(sentCodes)
      .set({ hash_code: hashCode, expire_after: sql`(now() AT TIME ZONE 'UTC') + interval '5 minutes'`, updated_at: sql`now() AT TIME ZONE 'UTC'` })
      .where(eq(sentCodes.id, id))
      .returning({ id: sentCodes.id });
    return row !== undefined;
  }

  /** Expires an unused sent code by ID so it can be retried. */
  static async expire(id: string): Promise<void> {
    const db = drizzle({ client: getDb() });
    await db
      .update(sentCodes)
      .set({ expire_after: sql`now() AT TIME ZONE 'UTC'` })
      .where(and(eq(sentCodes.id, id), eq(sentCodes.used, false)));
  }
}
