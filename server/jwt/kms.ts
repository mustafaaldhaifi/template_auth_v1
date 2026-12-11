import { randomBytes } from "node:crypto";
import { decrypt, encrypt } from "./crypto";
import { read_all_signin_keys, RedisWriteMonthly } from "./redis";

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

/**
 * Retrieves a signing key by its globally unique numeric identifier.
 * 1. Locate the stored key whose identifier ends with the requested number.
 * 2. Decode and decrypt its signing data.
 */
export async function get_signin_key(number: number) {
  // STEP 1: Find the key for the requested number.
  if (!Number.isSafeInteger(number) || number < 1) {
    throw new Error("Signing key number must be a positive integer.");
  }
  const keys = await read_all_signin_keys();
  const matches = Object.entries(keys).filter(([id]) =>
    new RegExp(`^(?:month:)?\\d{4}-\\d{2}-${number}$`).test(id),
  );
  if (matches.length === 0) return null;
  if (matches.length > 1) throw new Error(`Signing key number ${number} is not unique.`);

  // STEP 2: Decode and decrypt the stored signing data.
  const [JWT_KEY_ID, value] = matches[0];
  const encrypted = JSON.parse(Buffer.from(value, "base64").toString("utf8"));
  const { JWT_KEY, JWT_KEY_IAT, JWT_KEY_EXP } = JSON.parse(decrypt(encrypted)) as {
    JWT_KEY: string;
    JWT_KEY_IAT: number;
    JWT_KEY_EXP: number;
  };
  return { JWT_KEY_ID, JWT_KEY, JWT_KEY_IAT, JWT_KEY_EXP };
}
