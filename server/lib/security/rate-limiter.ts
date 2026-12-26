import { isIP } from "node:net";
import { RateLimiterRedis, RateLimiterRes } from "rate-limiter-flexible";
import { getRedis } from "../redis/redis-client";
import { ERRORS } from "../auth/errors/codes";

const limits = {
  login_ip: 30,
  login_device: 10,
} as const;

export function loginIp(headers: Headers) {
  // Vercel controls this header. Local Next.js supplies X-Forwarded-For instead.
  const raw = headers.get(process.env.VERCEL ? "x-vercel-forwarded-for" : "x-forwarded-for");
  const ip = raw?.split(",").at(-1)?.trim() ?? "";
  if (!isIP(ip) || ip.includes("%")) return "unknown";
  if (isIP(ip) === 4) return ip;
  return new URL(`http://[${ip}]`).hostname.slice(1, -1);
}

/**
 * Charge one request to a shared, fixed 60-second Redis window.
 * 1. Reuse the server connection and scope counters by policy.
 * 2. Bound Redis waits to three seconds.
 * 3. Return a timed rejection for exhausted quotas and propagate outages.
 */
export async function checkRateLimit(policy: keyof typeof limits, key: string): Promise<Response | null> {
  // STEP 1: The library updates the counter and expiry atomically.
  const consume = getRedis().then(storeClient => {
    const limiter = new RateLimiterRedis({
      storeClient, useRedisPackage: true, rejectIfRedisNotReady: true,
      keyPrefix: policy, points: limits[policy], duration: 60,
    });
    return limiter.consume(key);
  });

  // STEP 2: Avoid hanging login requests while Redis reconnects.
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([consume, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("Rate limiter timed out")), 3000);
    })]);
    return null;
  } catch (error) {
    // STEP 3: Round up so a client never retries before the window expires.
    if (!(error instanceof RateLimiterRes)) throw error;
    const retryAfter = Math.max(1, Math.ceil(error.msBeforeNext / 1000));
    const { code, status, message } = ERRORS.LOGIN_RATE_LIMITED;
    return Response.json({ code, message, retry_after: retryAfter }, {
      status, headers: { "Retry-After": String(retryAfter), "Cache-Control": "no-store" },
    });
  } finally {
    clearTimeout(timer);
  }
}
