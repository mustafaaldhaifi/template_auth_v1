import type { AuthErrorResponse } from "@mustafaaldhaifi/auth-types";
import { SERVER_CONFIG } from "../config/constants";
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
  return Response.json({ code, message, retry_after: retryAfter } satisfies AuthErrorResponse, {
    status, headers: { "Retry-After": String(retryAfter), "Cache-Control": "no-store" },
  });
}

async function withDeadline<T>(operation: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([operation, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("Rate limiter timed out")), SERVER_CONFIG.redis.rateLimitTimeoutMs);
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

export function checkIpRateLimit(route: Route, headers: Headers) {
  return checkRateLimit(route, { ip: requestIp(headers) });
}

// Each transition runs atomically. Pending checks expire separately from confirmed failures.
const failureWindow = `
  local history, pending, blocked = KEYS[1], KEYS[2], KEYS[3]
  local action, id, window = ARGV[1], ARGV[2], tonumber(ARGV[3])
  local clock = redis.call('TIME')
  local now = clock[1] * 1000 + math.floor(clock[2] / 1000)

  -- STEP 1: Reject blocked requests without changing any deadline.
  if action == 'reserve' then
    local ttl = redis.call('PTTL', blocked)
    if ttl > 0 then return ttl end
  else
    if redis.call('ZREM', pending, id) == 0 then return -1 end
    if action == 'success' then
      redis.call('DEL', history, blocked)
      return 0
    end
  end

  -- STEP 2: Only confirmed failures extend the rolling history.
  redis.call('ZREMRANGEBYSCORE', history, '-inf', now - window)
  if action == 'failure' then
    redis.call('ZADD', history, now, id)
    redis.call('PEXPIRE', history, window)
  end
  local count = redis.call('ZCARD', history)

  -- STEP 3: Block once at each threshold, never on re-entry after expiry.
  local limit = tonumber(ARGV[4])
  for i = 5, #ARGV, 2 do
    local threshold = tonumber(ARGV[i])
    if action == 'failure' and count == threshold then
      local delay = tonumber(ARGV[i+1])
      redis.call('SET', blocked, '1', 'PX', delay)
      return delay
    end
    if count < threshold then
      limit = threshold
      break
    end
  end
  if action == 'failure' then return 0 end

  -- STEP 4: Reserve only the slots left before the next threshold.
  if count >= limit then
    local oldest = redis.call('ZRANGE', history, 0, 0, 'WITHSCORES')
    return tonumber(oldest[2]) + window - now
  end
  local lease = ${SERVER_CONFIG.redis.pendingLeaseMs}
  redis.call('ZREMRANGEBYSCORE', pending, '-inf', now - lease)
  if count + redis.call('ZCARD', pending) >= limit then return ${SERVER_CONFIG.redis.pendingRetryMs} end
  redis.call('ZADD', pending, now, id)
  redis.call('PEXPIRE', pending, lease)
  return 0
`;

function identifierKey(field: RateLimitRule["field"], value: string) {
  // Callers normalize values according to their domain, including case-sensitive codes.
  if (field === "value") return createHash("sha256").update(value).digest("hex");
  return field === "device" ? value.toLowerCase() : value;
}

type Redis = Awaited<ReturnType<typeof getRedis>>;

function failureCounter(redis: Redis, key: string, rule: RateLimitRule, id: string) {
  const levels = rule.levels ?? [];
  const limit = rule.points ?? levels[levels.length - 1].attempts;
  const params = [rule.duration * 1000, limit, ...levels.flatMap(level => [level.attempts, level.block * 1000])];
  const pending = key + ":pending";
  return {
    error: rule.error,
    cancel: () => withDeadline(redis.zRem(pending, id)),
    async update(action: "reserve" | "failure" | "success") {
      const result = await withDeadline(redis.eval(failureWindow, {
        keys: [key, pending, key + ":block"],
        arguments: [action, id, ...params.map(String)],
      }));
      if (typeof result !== "number" || result < 0) throw new Error("Invalid rate limiter reservation");
      return result;
    },
  };
}

async function chargeRequest(redis: Redis, prefix: string, key: string, rule: RateLimitRule & { points: number }) {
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
 * 3. Commit failures and report new blocks, or reset history on success.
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
  const reserved: ReturnType<typeof failureCounter>[] = [];
  const id = randomUUID();
  try {
    for (const rule of rules) {
      const prefix = `rate_limit:${route}:${rule.field}`;
      const value = identifierKey(rule.field, identifiers[rule.field]!);
      let wait: number;
      if (rule.countOn === "all") {
        wait = await chargeRequest(redis, prefix, value, rule);
      } else {
        const counter = failureCounter(redis, `${prefix}:${value}`, rule, id);
        wait = await counter.update("reserve");
        if (!wait) reserved.push(counter);
      }
      if (wait > 0) return limitedResponse(rule.error ?? policy.error, wait);
    }

    // STEP 3: Return the cooldown on the failure that triggers it.
    if (!verify) return null;
    const result = await verify();
    const outcome = result === null ? "failure" : "success";
    const waits = await Promise.all(reserved.map(counter => counter.update(outcome)));
    const index = waits.findIndex(wait => wait > 0);
    const error = reserved[index]?.error ?? policy.error;
    reserved.length = 0;
    return index < 0 ? result : limitedResponse(error, waits[index]);
  } finally {
    // STEP 4: Roll back only this request's uncommitted slots.
    await Promise.all(reserved.map(counter => counter.cancel()));
  }
}
