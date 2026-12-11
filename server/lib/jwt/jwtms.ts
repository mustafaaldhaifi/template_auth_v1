import { createHmac } from "node:crypto";
import { get_signin_key } from "../sigining_key/kms";

/**
 * Creates a 20-minute JWT for the temporary user.
 * 1. Retrieve the current signing key.
 * 2. Encode the header and claims, then sign them with HS256.
 */
export async function createJWT(user_id:string,iid:string): Promise<string> {
  // STEP 1: Retrieve the signing key without exposing it to the caller.
  const signingKey = await get_signin_key();

  // STEP 2: Encode and sign the JWT for the temporary user.
  const now = Math.floor(Date.now() / 1000);
  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const payload = [
    encode({ alg: "HS256", typ: "JWT", kid: signingKey.id,iid }),
    encode({ sub: user_id, iat: now, exp: now + 20 * 60 }),
  ].join(".");
  const signature = createHmac("sha256", Buffer.from(signingKey.value, "hex"))
    .update(payload)
    .digest("base64url");

  return `${payload}.${signature}`;
}
