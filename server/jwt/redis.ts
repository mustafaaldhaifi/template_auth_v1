import { createClient } from "redis";

const createRedisClient = (url: string) => createClient({ url });
let connection: Promise<ReturnType<typeof createRedisClient>> | undefined;

const signingKeyName = (id: string) => `jwt:signing_keys:${id}`;

/**
 * Stores one signing key per month with a globally increasing suffix.
 * 1. Find existing monthly identifiers and their greatest number.
 * 2. Skip an existing month or reserve the next global number atomically.
 */
export async function RedisWriteMonthly(month: string, value: string): Promise<string | null> {
  const client = await getRedis();
  let greatestNumber = 0;
  let monthExists = false;
  for await (const keys of client.scanIterator({ MATCH: "jwt:signing_keys:*", COUNT: 100 })) {
    for (const key of keys) {
      const match = /^jwt:signing_keys:(?:month:)?(\d{4}-\d{2})-(\d+)$/.exec(key);
      if (!match) continue;
      if (match[1] === month) monthExists = true;
      greatestNumber = Math.max(greatestNumber, Number(match[2]));
    }
  }
  if (monthExists) return null;

  const result = await client.eval(`
    if #redis.call('KEYS', ARGV[2] .. ARGV[1] .. '-*') > 0 or
       #redis.call('KEYS', ARGV[2] .. 'month:' .. ARGV[1] .. '-*') > 0 then
      return false
    end
    local current = tonumber(redis.call('GET', KEYS[1]) or '0')
    if current < tonumber(ARGV[4]) then redis.call('SET', KEYS[1], ARGV[4]) end
    local number = redis.call('INCR', KEYS[1])
    local id = ARGV[1] .. '-' .. number
    redis.call('SET', ARGV[2] .. id, ARGV[3])
    return id
  `, {
    keys: ["jwt:signing_key_sequence"],
    arguments: [month, "jwt:signing_keys:", value, String(greatestNumber)],
  });
  return result === null || result === false ? null : String(result);
}

/**
 * Returns the shared Redis connection for this script.
 * 1. Read and validate the connection URL when first needed.
 * 2. Connect once and clear the cached connection if it fails.
 */
async function getRedis() {
  if (!connection) {
    // STEP 1: Validate the URL and require TLS in production.
    const url = process.env.REDIS_URL;
    if (!url) throw new Error("REDIS_URL is not configured.");
    const parsed = new URL(url);
    if (parsed.protocol !== "rediss:" && parsed.protocol !== "redis:") {
      throw new Error("REDIS_URL must use redis:// or rediss://.");
    }
    if (
      process.env.NODE_ENV === "production" &&
      parsed.protocol !== "rediss:"
    ) {
      throw new Error(
        "Redis Cloud requires a TLS rediss:// URL in production.",
      );
    }
    // STEP 2: Cache the connection and reset it after a failed attempt.
    const client = createRedisClient(url);
    client.on("error", () => {});
    connection = client
      .connect()
      .then(() => client)
      .catch(async (error) => {
        connection = undefined;
        await client.destroy();
        throw error;
      });
  }
  return connection;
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
  const prefix = "jwt:signing_keys:";
  const values: Record<string, string> = {};

  for await (const keys of client.scanIterator({
    MATCH: `${prefix}*`,
    COUNT: 100,
  })) {
    for (const key of keys) {
      const value = await client.get(key);
      if (value !== null) {
        values[key.slice(prefix.length)] = value;
      }
    }
  }

  return values;
}
