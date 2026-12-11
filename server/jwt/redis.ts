import { createClient } from "redis";

const createRedisClient = (url: string) => createClient({ url });
let connection: Promise<ReturnType<typeof createRedisClient>> | undefined;

const signingKeyName = (id: string) => `signing_keys:${id}`;

/**
 * Checks whether the month already has a signing key.
 * 1. Scan signing key identifiers.
 * 2. Return whether the month has a key.
 */
export async function checkSigningKeyMonth(month: string): Promise<boolean> {
  // STEP 1: Read the stored signing key identifiers.
  const keys = await read_all_signin_keys();
  let monthExists = false;
  for (const key of Object.keys(keys)) {
    const match = /^(\d{4}-\d{2})_[0-9a-f-]{36}$/i.exec(key);
    if (!match) continue;
    if (match[1] === month) monthExists = true;
  }

  // STEP 2: Return the month status.
  return monthExists;
}

/**
 * Stores a new monthly signing key with a UUID.
 * 1. Recheck the month inside Redis to prevent concurrent duplicates.
 * 2. Store the encrypted value under the supplied identifier.
 */
export async function RedisWriteMonthly(month: string, id: string, value: string): Promise<string | null> {
  const client = await getRedis();
  // STEP 1: Keep the final duplicate check in the atomic operation.
  const result = await client.eval(`
    if #redis.call('KEYS', ARGV[1] .. '_*') > 0 then return false end
    if redis.call('SET', KEYS[1], ARGV[2], 'NX') then return ARGV[3] end
    return false
  `, {
    keys: [signingKeyName(id)],
    arguments: [signingKeyName(month), value, id],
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
  const prefix = "signing_keys:";
  const values: Record<string, string> = {};

  for await (const keys of client.scanIterator({
    MATCH: `${prefix}????-??_*`,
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
