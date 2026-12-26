import { createHash, randomUUID } from "node:crypto";
import { isIP } from "node:net";
import { RateLimiterRedis, RateLimiterRes } from "rate-limiter-flexible";
import type { ErrorDefinition } from "../auth/errors/codes";
import { getRedis } from "../redis/redis-client";
import { rateLimits, type RateLimitRule } from "./config";

type Route = keyof typeof rateLimits;
type Identifiers = Partial<Record<(typeof rateLimits)[Route]["rules"][number]["field"], string>>;

function limitedResponse({ code, status, message }: ErrorDefinition, ms: number) {
  const retryAfter = Math.max(1, Math.ceil(ms / 1000));
  return Response.json({ code, message, retry_after: retryAfter }, {
    status, headers: { "Retry-After": String(retryAfter), "Cache-Control": "no-store" },
  });
}

async function withDeadline<T>(operation: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([operation, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("Rate limiter timed out")), 3000);
    })]);
  } finally {
    clearTimeout(timer);
  }
}

export function requestIp(headers: Headers) {
  // Vercel controls this header. Local Next.js supplies X-Forwarded-For instead.
  const raw = headers.get(process.env.VERCEL ? "x-vercel-forwarded-for" : "x-forwarded-for");
  const ip = raw?.split(",").at(-1)?.trim() ?? "";
  if (!isIP(ip) || ip.includes("%")) return "unknown";
  if (isIP(ip) === 4) return ip;
  return new URL(`http://[${ip}]`).hostname.slice(1, -1);
}

// Reserve before verification so concurrent requests share the same limit.
const reserveAttempt = `
  local clock = redis.call('TIME')
  local now = clock[1] * 1000 + math.floor(clock[2] / 1000)
  local window = tonumber(ARGV[1])
  redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - window)
  if redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[2]) then
    local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
    return tonumber(oldest[2]) + window - now
  end
  redis.call('ZADD', KEYS[1], now, ARGV[3])
  redis.call('PEXPIRE', KEYS[1], window)
  return 0
`;

function identifierKey(field: RateLimitRule["field"], value: string) {
  // Callers normalize values according to their domain, including case-sensitive codes.
  if (field === "value") return createHash("sha256").update(value).digest("hex");
  return field === "device" ? value.toLowerCase() : value;
}

type Redis = Awaited<ReturnType<typeof getRedis>>;

async function chargeRequest(redis: Redis, prefix: string, key: string, rule: RateLimitRule) {
  const limiter = new RateLimiterRedis({
    storeClient: redis, useRedisPackage: true, rejectIfRedisNotReady: true,
    keyPrefix: prefix, points: rule.points, duration: rule.duration,
  });
  try {
    await withDeadline(limiter.consume(key));
    return 0;
  } catch (error) {
    if (!(error instanceof RateLimiterRes)) throw error;
    return Math.max(1, error.msBeforeNext);
  }
}

/**
 * Apply the supplied identifiers at the current validation stage.
 * 1. Resolve configured rules and require a verifier for failure counters.
 * 2. Charge all requests or reserve slots for pending verification.
 * 3. Keep reservations on null (failed verification), reset them on success.
 * 4. Release pending slots on errors or rejection by another rule.
 */
export async function checkRateLimit<T = never>(
  route: Route,
  identifiers: Identifiers,
  verify?: () => Promise<T | null>,
): Promise<T | Response | null> {
  // STEP 1: Never silently skip an unconfigured field or a missing verifier.
  const policy = rateLimits[route];
  const rules: readonly RateLimitRule[] = policy.rules.filter(rule => identifiers[rule.field] !== undefined);
  if (!rules.length || rules.length !== Object.keys(identifiers).length) throw new Error("Unknown rate limit field");
  if (!verify && rules.some(rule => rule.countOn === "failure")) throw new Error("Missing rate limit verifier");
  const redis = await withDeadline(getRedis());
  if (!redis.isReady) throw new Error("Rate limiter unavailable");

  // STEP 2: Keep independent counters for each route and field.
  const reserved: string[] = [];
  const id = randomUUID();
  try {
    for (const rule of rules) {
      const prefix = `rate_limit:${route}:${rule.field}`;
      const value = identifierKey(rule.field, identifiers[rule.field]!);
      let wait: number;
      if (rule.countOn === "all") {
        wait = await chargeRequest(redis, prefix, value, rule);
      } else {
        const key = `${prefix}:${value}`;
        const result = await withDeadline(redis.eval(reserveAttempt, {
          keys: [key], arguments: [String(rule.duration * 1000), String(rule.points), id],
        }));
        if (typeof result !== "number") throw new Error("Invalid rate limiter response");
        wait = result;
        if (!wait) reserved.push(key);
      }
      if (wait > 0) return limitedResponse(rule.error ?? policy.error, wait);
    }

    // STEP 3: Only an explicit null counts as a verification failure.
    if (!verify) return null;
    const result = await verify();
    if (result !== null) {
      await Promise.all(reserved.map(key => withDeadline(redis.del(key))));
    }
    reserved.length = 0;
    return result;
  } finally {
    // STEP 4: Roll back only this request's uncommitted slots.
    await Promise.all(reserved.map(key => withDeadline(redis.zRem(key, id))));
  }
}
