import { SERVER_CONFIG } from "../../config/constants";
import { createHmac, timingSafeEqual } from "node:crypto";
import { get_signin_key, get_signin_key_by_uuid } from "../sigining_key/kms";
import { UUID_PATTERN } from "../validate/request";

export const ACCESS_SECONDS = SERVER_CONFIG.jwt.accessSeconds;

/**
 * Creates a JWT for a session within the configured access lifetime.
 * 1. Retrieve the current signing key.
 * 2. Encode the header and claims, then sign them with HS256.
 * The optional session deadline limits access tokens issued near session expiry.
 */
export async function createJWT(
  user_id: string,
  iid: string,
  tid: string,
  expiresAt = Math.floor(Date.now() / 1000) + ACCESS_SECONDS,
): Promise<string> {
  // STEP 1: Retrieve the signing key without exposing it to the caller.
  const signingKey = await get_signin_key();

  // STEP 2: Sign the session ID as a string to preserve PostgreSQL bigint precision.
  const now = Math.floor(Date.now() / 1000);
  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const payload = [
    encode({ alg: "HS256", typ: "JWT", kid: signingKey.id, iid, tid }),
    encode({ sub: user_id, iat: now, exp: Math.min(now + ACCESS_SECONDS, expiresAt) }),
  ].join(".");
  const signature = createHmac("sha256", Buffer.from(signingKey.value, "hex"))
    .update(payload)
    .digest("base64url");

  return `${payload}.${signature}`;
}

/**
 * Returns signed user and session IDs for valid or expired tokens, or a rejection reason.
 * 1. Parse and validate the token structure.
 * 2. Distinguish a missing key from a failed or stalled lookup.
 * 3. Verify the HS256 signature before checking installation and expiration.
 */
export async function checkJWT(
  token: string,
  installation_id: string,
): Promise<
  | { user_id: string; session_id: string; error: null }
  | { user_id: string; session_id: string; error: "expired" }
  | { user_id: null; error: "invalid" }
  | { user_id: null; error: "key_unavailable" }
  | { user_id: null; error: "installation_mismatch" }
> {
  const invalid = { user_id: null, error: "invalid" } as const;
  // STEP 1: Reject malformed tokens and unsupported claims.
  const parts = token.split(".");
  if (
    parts.length !== 3 ||
    parts.some((part) => !/^[A-Za-z0-9_-]+$/.test(part))
  ) {
    return invalid;
  }

  let header: Record<string, unknown>;
  let claims: Record<string, unknown>;
  try {
    const decodedHeader = JSON.parse(
      Buffer.from(parts[0], "base64url").toString("utf8"),
    );
    const decodedClaims = JSON.parse(
      Buffer.from(parts[1], "base64url").toString("utf8"),
    );
    if (
      !decodedHeader ||
      typeof decodedHeader !== "object" ||
      Array.isArray(decodedHeader) ||
      !decodedClaims ||
      typeof decodedClaims !== "object" ||
      Array.isArray(decodedClaims)
    ) {
      return invalid;
    }
    header = decodedHeader;
    claims = decodedClaims;
  } catch {
    return invalid;
  }

  const now = Math.floor(Date.now() / 1000);
  if (
    header.alg !== "HS256" ||
    header.typ !== "JWT" ||
    typeof header.kid !== "string" ||
    !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(header.kid) ||
    typeof header.iid !== "string" ||
    typeof header.tid !== "string" || !/^[1-9]\d{0,18}$/.test(header.tid) ||
    BigInt(header.tid) > BigInt("9223372036854775807") ||
    typeof claims.sub !== "string" ||
    !UUID_PATTERN.test(claims.sub) ||
    !Number.isSafeInteger(claims.iat) ||
    !Number.isSafeInteger(claims.exp) ||
    (claims.exp as number) <= (claims.iat as number)
  ) {
    return invalid;
  }

  // STEP 2: A Redis reconnect can outlast the request. Keep the session retryable.
  let signingKey: string | null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    signingKey = await Promise.race([
      get_signin_key_by_uuid(header.kid),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Signing key lookup timed out")), SERVER_CONFIG.jwt.keyLookupTimeoutMs);
      }),
    ]);
  } catch {
    return { user_id: null, error: "key_unavailable" };
  } finally {
    clearTimeout(timer);
  }
  if (signingKey === null) return invalid;

  // STEP 3: Only authenticated claims can identify a session or report expiration.
  const supplied = Buffer.from(parts[2], "base64url");
  const expected = createHmac("sha256", Buffer.from(signingKey, "hex"))
    .update(`${parts[0]}.${parts[1]}`)
    .digest();
  if (
    supplied.length !== expected.length ||
    !timingSafeEqual(supplied, expected)
  ) {
    return invalid;
  }
  if (header.iid !== installation_id) {
    return { user_id: null, error: "installation_mismatch" };
  }
  if ((claims.iat as number) > now) return invalid;
  if ((claims.exp as number) <= now) {
    return { user_id: claims.sub, session_id: header.tid, error: "expired" };
  }

  return { user_id: claims.sub, session_id: header.tid, error: null };
}
