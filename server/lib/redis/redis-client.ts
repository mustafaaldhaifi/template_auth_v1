import { createClient } from "redis";

const createRedisClient = (url: string) => createClient({ url });
let connection: Promise<ReturnType<typeof createRedisClient>> | undefined;

/**
 * Returns the shared Redis connection for this server process.
 * 1. Read and validate the connection URL when first needed.
 * 2. Connect once and clear the cached connection if it fails.
 */
export async function getRedis() {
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
