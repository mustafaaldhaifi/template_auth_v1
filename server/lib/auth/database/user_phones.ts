import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/neon-http";
import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { getDb } from "../../db/neon/db";

export const userPhones = pgTable("user_phones", {
  id: uuid("id").primaryKey(),
  user_id: uuid("user_id").notNull(),
  phone: text("phone").notNull(),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type UserPhoneRow = typeof userPhones.$inferSelect;

export class UserPhones_T_MS {
  /** Inserts a user phone and returns its ID. */
  static async insert(input: { id: string; user_id: string; phone: string }): Promise<string> {
    const db = drizzle({ client: getDb() });
    await db.insert(userPhones).values(input);
    return input.id;
  }

  /** Reads the first user phone matching the number. */
  static async read(phone: string): Promise<UserPhoneRow | null> {
    const db = drizzle({ client: getDb() });
    const [row] = await db.select().from(userPhones).where(eq(userPhones.phone, phone)).limit(1);
    return row ?? null;
  }

  /** Updates a phone number by row ID and reports whether it exists. */
  static async update(id: string, phone: string): Promise<boolean> {
    const db = drizzle({ client: getDb() });
    const [row] = await db.update(userPhones).set({ phone }).where(eq(userPhones.id, id)).returning({ id: userPhones.id });
    return row !== undefined;
  }
}
