import { randomBytes } from "node:crypto";
import { encrypt } from "./crypto";
import { RedisWrite } from "./redis";

/**
 * Creates a signing key for the selected month.
 * 1. Calculate the key's issue and expiration times.
 * 2. Build the month's single signing key identifier.
 * 3. Generate and store the key only if its identifier is unused.
 */
export async function add_signin_key(month_set: number) {
  // STEP 1: Calculate the selected month's Unix timestamps.
  const date = Date.now();
  const currentDate = new Date(date);
  const year = currentDate.getUTCFullYear();
  const month = currentDate.getUTCMonth();

  let JWT_KEY_IAT: number;
  let JWT_KEY_EXP: number;

  if (month_set == 0) {
    JWT_KEY_IAT = Math.floor(currentDate.getTime() / 1000);

    // وقت الانتهاء: بداية الشهر القادم (1 يناير 2027 الساعة 00:00 UTC)
    JWT_KEY_EXP = Math.floor(Date.UTC(year, month + 1, 1) / 1000);
  } else if (month_set == 1) {
    JWT_KEY_IAT = Math.floor(
      Date.UTC(currentDate.getUTCFullYear(), month + 1, 1) / 1000,
    );
    JWT_KEY_EXP = Math.floor(
      Date.UTC(currentDate.getUTCFullYear(), month + 2, 1) / 1000,
    );
  } else {
    return;
  }

  // STEP 2: Use a single identifier for the selected month.
  const keyMonth = month_set === 0 ? month : month + 1;
  const monthId = new Date(Date.UTC(year, keyMonth, 1)).toISOString().slice(0, 7);
  const JWT_KEY_ID = `month:${monthId}-1`;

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

  // process.stdout.write(`DATE=${date}\n\n`);
  // process.stdout.write(`JWT_KEY_ID=${JWT_KEY_ID}\n\n`);
  // process.stdout.write(`${JWT_KEY_STRING_DATA}\n\n`);
  // process.stdout.write(`JWT_KEY_STRING_DATA_ENCRYPTED_DECODED=${encoded}\n\n`);

  await RedisWrite(JWT_KEY_ID, encoded);

  return { JWT_KEY, JWT_KEY_IAT, JWT_KEY_EXP };
}
