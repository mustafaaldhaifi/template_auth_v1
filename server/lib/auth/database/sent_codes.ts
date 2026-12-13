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
  /** Inserts a sent code with a five-minute expiry and returns its ID. */
  static async insert(input: { id: string; hash_code: string; identifier: string; device_id: number; type: string; payload?: SentCodePayload }): Promise<string> {
    const { id, hash_code, identifier, device_id, type, payload } = input;
    const db = drizzle({ client: getDb() });
    await db
      .insert(sentCodes)
      .values({ id, hash_code, identifier, device_id, type, payload: payload ?? null, expire_after: sql`(now() AT TIME ZONE 'UTC') + interval '5 minutes'` });
    return id;
  }

  /** Reads a sent code matching its ID, identifier, payload fields, type, and device. */
  static async read(input: { id: string; identifier: string; payload: SentCodePayload; type: string; device_id: number }): Promise<SentCodeRow | null> {
    const { id, identifier, payload, type, device_id } = input;
    const db = drizzle({ client: getDb() });
    const [row] = await db
      .select()
      .from(sentCodes)
      .where(
        and(
          eq(sentCodes.id, id),
          eq(sentCodes.identifier, identifier),
          eq(sentCodes.device_id, device_id),
          sql`${sentCodes.payload}::jsonb @> ${JSON.stringify(payload)}::jsonb`,
          eq(sentCodes.type, type),
        ),
      )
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
