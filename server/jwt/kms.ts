import { randomBytes } from "node:crypto";
import { encrypt } from "./crypto";
import { RedisWriteMonthly } from "./redis";

/**
 * Creates a signing key for the selected month.
 * 1. Select the current month or the next month in the final hour.
 * 2. Identify the selected month.
 * 3. Store one key for that month with a unique sequence number.
 */
export async function add_signin_key() {
  // STEP 1: Select the month and calculate its Unix timestamps.
  const currentDate = new Date()
  const year = currentDate.getUTCFullYear();
  const month = currentDate.getUTCMonth();
  const nextMonthStart = Date.UTC(year, month + 1, 1);
  const keyMonth = nextMonthStart - currentDate.getTime() <= 60 * 60 * 1000
    ? month + 1
    : month;
  const JWT_KEY_IAT = Math.floor(
    (keyMonth === month ? currentDate.getTime() : nextMonthStart) / 1000,
  );
  const JWT_KEY_EXP = Math.floor(Date.UTC(year, keyMonth + 1, 1) / 1000);

  // STEP 2: Identify the selected month.
  const monthId = new Date(Date.UTC(year, keyMonth, 1)).toISOString().slice(0, 7);

  // STEP 3: Generate, encrypt, and store the key if absent.
  const JWT_KEY = randomBytes(32).toString("hex");
  const JWT_KEY_STRING_DATA = JSON.stringify({
    JWT_KEY,
    JWT_KEY_IAT,
    JWT_KEY_EXP,
  });

  const encrypted = encrypt(JWT_KEY_STRING_DATA);
  const encoded = Buffer.from(JSON.stringify(encrypted), "utf8").toString(
    "base64",
  );

  const JWT_KEY_ID = await RedisWriteMonthly(monthId, encoded);
  if (JWT_KEY_ID === null) return;

  return { JWT_KEY_ID, JWT_KEY, JWT_KEY_IAT, JWT_KEY_EXP };
}
