import { phoneInbox } from "../delivery/phone-code-sender";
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

  /** Only registrations confirmed through this inbox may use it for recovery. */
  static async readForRecovery(phone: string) {
    const sql = getDb();
    const [account] = await sql`
      SELECT p.user_id FROM user_phones p
      JOIN users u ON u.id = p.user_id AND u.deletion_requested_at IS NULL
      JOIN sent_codes signup ON signup.id = p.id AND signup.identifier = p.phone
      WHERE p.phone = ${phone} AND signup.used AND signup.type = 'signup'
        AND signup.payload->>'phone_inbox' = ${phoneInbox}
        AND signup.payload->>'user_id' = p.user_id::text
    `;
    return account as { user_id: string } | undefined;
  }

  /** Updates a phone number by row ID and reports whether it exists. */
  static async update(id: string, phone: string): Promise<boolean> {
    const db = drizzle({ client: getDb() });
    const [row] = await db.update(userPhones).set({ phone }).where(eq(userPhones.id, id)).returning({ id: userPhones.id });
    return row !== undefined;
  }
}
