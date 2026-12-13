import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/neon-http";
import { integer, json, pgTable, serial, text } from "drizzle-orm/pg-core";
import { getDb } from "../../db/neon/db";

type DeviceDetail = { name: string; os_version: string };

export const devices = pgTable("devices", {
  id: serial("id").primaryKey(),
  intallation_id: text("intallation_id").notNull(),
  platform_id: integer("platform_id").notNull(),
  detail: json("detail").$type<DeviceDetail>().notNull(),
});

export class Devices_T_MS {
  /**
   * Resolves the stored device ID for an installation.
   * 1. Read the matching device.
   * 2. Return its ID only when it fits the sent code reference.
   */
  static async read(installationId: string): Promise<number | null> {
    // STEP 1: Find the registered device.
    const db = drizzle({ client: getDb() });
    const [device] = await db.select({ id: devices.id }).from(devices).where(eq(devices.intallation_id, installationId)).limit(1);

    // STEP 2: Keep the ID within the sent_codes.device_id range.
    const id = Number(device?.id);
    return Number.isSafeInteger(id) && id > 0 && id <= 2147483647 ? id : null;
  }

  /** Inserts a device and returns its database-generated ID. */
  static async insert(installationId: string, platformId: number, detail: DeviceDetail): Promise<number> {
    const db = drizzle({ client: getDb() });
    const [device] = await db.insert(devices).values({ intallation_id: installationId, platform_id: platformId, detail }).returning({ id: devices.id });
    return Number(device.id);
  }
}
