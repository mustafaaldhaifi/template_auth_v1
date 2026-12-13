import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/neon-http";
import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { getDb } from "../../db/neon/db";

export const userEmails = pgTable("user_emails", {
  id: uuid("id").primaryKey(),
  user_id: uuid("user_id").notNull(),
  email: text("email").notNull(),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type UserEmailRow = typeof userEmails.$inferSelect;

export class UserEmails_T_MS {
  /** Inserts a user email and returns its ID. */
  static async insert(input: { id: string; user_id: string; email: string }): Promise<string> {
    const db = drizzle({ client: getDb() });
    await db.insert(userEmails).values(input);
    return input.id;
  }

  /** Reads the first user email matching the address. */
  static async read(email: string): Promise<UserEmailRow | null> {
    const db = drizzle({ client: getDb() });
    const [row] = await db.select().from(userEmails).where(eq(userEmails.email, email)).limit(1);
    return row ?? null;
  }

  /** Updates an email by row ID and reports whether it exists. */
  static async update(id: string, email: string): Promise<boolean> {
    const db = drizzle({ client: getDb() });
    const [row] = await db.update(userEmails).set({ email }).where(eq(userEmails.id, id)).returning({ id: userEmails.id });
    return row !== undefined;
  }
}
