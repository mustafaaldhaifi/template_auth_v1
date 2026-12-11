import { getRedis } from "../redis/redis-client";

const signingKeyName = (id: string) => `signing_keys:${id}`;

/**
 * Stores a new monthly signing key with a UUID.
 * 1. Recheck the month inside Redis to prevent concurrent duplicates.
 * 2. Store the encrypted value under the supplied identifier.
 */
export async function RedisWriteMonthly(
  month: string,
  id: string,
  value: string,
): Promise<string | null> {
  const client = await getRedis();
  // STEP 1: Keep the final duplicate check in the atomic operation.
  const result = await client.eval(
    `
    if #redis.call('KEYS', ARGV[1] .. '_*') > 0 then return false end
    if redis.call('SET', KEYS[1], ARGV[2], 'NX') then return ARGV[3] end
    return false
  `,
    {
      keys: [signingKeyName(id)],
      arguments: [signingKeyName(month), value, id],
    },
  );
  return result === null || result === false ? null : String(result);
}

export async function RedisWrite(key: string, value: string) {
  const client = await getRedis();
  try {
    const result = await client.set(signingKeyName(key), value, { NX: true });
    if (result === "OK") console.log("Redis write: OK");
  } finally {
    // await client.del(key);
  }
}

export async function RedisREAD(key: string) {
  const client = await getRedis();
  try {
    const storedValue = await client.get(signingKeyName(key));
    if (storedValue === null) throw new Error("Redis read cannot find value.");
    console.log("Redis read: OK");
    return storedValue;
  } finally {
    // await client.del(key);
  }
}

export async function read_all_signin_keys(): Promise<Record<string, string>> {
  const client = await getRedis();
  const prefix = "signing_keys:";
  const values: Record<string, string> = {};

  for await (const keys of client.scanIterator({
    MATCH: `${prefix}????-??_*`,
    COUNT: 100,
  })) {
    if (keys.length === 0) continue;

    const results = await client.mGet(keys);

    keys.forEach((key, index) => {
      const value = results[index];

      if (value !== null) {
        values[key.slice(prefix.length)] = value;
      }
    });
  }

  return values;
}
