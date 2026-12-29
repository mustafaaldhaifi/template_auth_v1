import { SERVER_CONFIG } from "../../config/constants";
import { getRedis } from "../../redis/redis-client";

const signingKeyName = (id: string) => `signing_keys:${id}`;

/**
 * Stores a new monthly signing key with a UUID.
 * 1. Return the existing month's Redis name and encrypted value.
 * 2. Otherwise store and return the new name and value atomically.
 */
export async function write(
  month: string,
  id: string,
  value: string,
): Promise<{ redisKey: string; value: string }> {
  const client = await getRedis();
  // STEP 1: Read any existing month's value inside the atomic operation.
  const result = await client.eval(
    `
    local existing = redis.call('KEYS', ARGV[1] .. '_*')
    if #existing > 1 then return redis.error_reply('Multiple signing keys exist for this month') end
    if #existing == 1 then return {existing[1], redis.call('GET', existing[1])} end
    -- STEP 2: Store the candidate and return its name and encrypted value.
    if redis.call('SET', KEYS[1], ARGV[2], 'NX') then return {KEYS[1], ARGV[2]} end
    return redis.error_reply('Signing key identifier already exists')
  `,
    { keys: [signingKeyName(id)], arguments: [signingKeyName(month), value] },
  );
  if (
    !Array.isArray(result) ||
    result.length !== 2 ||
    typeof result[0] !== "string" ||
    typeof result[1] !== "string"
  ) {
    throw new Error("Unexpected Redis signing key result.");
  }
  return { redisKey: result[0], value: result[1] };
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

/**
 * Read encrypted signing keys in Redis batches.
 * 1. Scan only names matching the monthly key format.
 * 2. Collect values still present when each batch is fetched.
 */
export async function read_all_signin_keys(): Promise<Record<string, string>> {
  // STEP 1: Scan by prefix and month without loading unrelated values.
  const client = await getRedis();
  const prefix = "signing_keys:";
  const values: Record<string, string> = {};

  for await (const keys of client.scanIterator({
    MATCH: `${prefix}????-??_*`, COUNT: SERVER_CONFIG.redis.signingKeyScanCount,
  })) {
    if (keys.length === 0) continue;

    // STEP 2: A key may disappear between the scan and the batch read.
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
