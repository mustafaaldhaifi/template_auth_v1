import { createHmac, timingSafeEqual } from "node:crypto";
import { get_signin_key, get_signin_key_by_uuid } from "../sigining_key/kms";

/**
 * Creates a 20-minute JWT for the temporary user.
 * 1. Retrieve the current signing key.
 * 2. Encode the header and claims, then sign them with HS256.
 */
export async function createJWT(user_id: string, iid: string): Promise<string> {
  // STEP 1: Retrieve the signing key without exposing it to the caller.
  const signingKey = await get_signin_key();

  // STEP 2: Encode and sign the JWT for the temporary user.
  const now = Math.floor(Date.now() / 1000);
  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const payload = [
    encode({ alg: "HS256", typ: "JWT", kid: signingKey.id, iid }),
    encode({ sub: user_id, iat: now, exp: now + 1 * 60 }),
  ].join(".");
  const signature = createHmac("sha256", Buffer.from(signingKey.value, "hex"))
    .update(payload)
    .digest("base64url");

  return `${payload}.${signature}`;
}

/**
 * Returns the user ID from a JWT valid for its signing key and installation.
 * 1. Parse the token and validate its header, claims, and lifetime.
 * 2. Load the key selected by kid and compare the HS256 signature.
 */
export async function checkJWT(token: string, installation_id: string): Promise<string | null> {
  // STEP 1: Reject malformed tokens and invalid or expired claims.
  const parts = token.split(".");
  if (parts.length !== 3 || parts.some((part) => !/^[A-Za-z0-9_-]+$/.test(part))) {
    return null;
  }

  let header: Record<string, unknown>;
  let claims: Record<string, unknown>;
  try {
    const decodedHeader = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    const decodedClaims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    if (!decodedHeader || typeof decodedHeader !== "object" || Array.isArray(decodedHeader) ||
        !decodedClaims || typeof decodedClaims !== "object" || Array.isArray(decodedClaims)) {
      return null;
    }
    header = decodedHeader;
    claims = decodedClaims;
  } catch {
    return null;
  }

  const now = Math.floor(Date.now() / 1000);
  if (header.alg !== "HS256" || header.typ !== "JWT" ||
      typeof header.kid !== "string" ||
      !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(header.kid) ||
      header.iid !== installation_id ||
      typeof claims.sub !== "string" || claims.sub.length === 0 ||
      !Number.isSafeInteger(claims.iat) || !Number.isSafeInteger(claims.exp) ||
      (claims.iat as number) > now || (claims.exp as number) <= now ||
      (claims.exp as number) <= (claims.iat as number)) {
    return null;
  }

  // STEP 2: Verify the signature with the key identified by kid.
  let signingKey: string;
  try {
    signingKey = await get_signin_key_by_uuid(header.kid as string);
  } catch {
    return null;
  }
  const supplied = Buffer.from(parts[2], "base64url");
  const expected = createHmac("sha256", Buffer.from(signingKey, "hex"))
    .update(`${parts[0]}.${parts[1]}`)
    .digest();
  return supplied.length === expected.length && timingSafeEqual(supplied, expected)
    ? claims.sub as string
    : null;
}
