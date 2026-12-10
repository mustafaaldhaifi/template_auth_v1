import { randomBytes, randomUUID } from "node:crypto";
import { decrypt, encrypt } from "./crypto";
import { read_all_signin_keys, RedisWrite } from "./redis";

/**
 * Ensures a signing key exists for next month.
 * 1. Calculate next month's start and end.
 * 2. Check the stored keys for that month.
 * 3. Generate, encrypt, and store a key only when missing.
 * 4. 0 current month / 1 next month.
 */
export async function add_signin_key(month_set: number) {
  // STEP 1: Calculate next month's Unix timestamps.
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

  // STEP 2: Check whether next month's key already exists.
  const keys = await read_all_signin_keys();
  const nextMonthKeyExists = Object.values(keys).some((value) => {
    const encrypted = JSON.parse(Buffer.from(value, "base64").toString("utf8"));
    const keyData = JSON.parse(decrypt(encrypted)) as {
      JWT_KEY: string;
      JWT_KEY_IAT: number;
      JWT_KEY_EXP: number;
    };
    console.log(keyData);

    return keyData.JWT_KEY_IAT === JWT_KEY_IAT;
  });

  if (nextMonthKeyExists) return;

  // STEP 3: Generate and store next month's key.
  const JWT_KEY_ID = randomUUID();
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
