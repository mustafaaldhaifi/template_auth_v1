import type { NextRequest } from "next/server";
import { validateCredentials } from "../../../../lib/auth/read-credentials";
import { getSignupDeviceId, startSignup } from "../../../../lib/auth/signup";
import { send_email } from "../../../../lib/auth/email/emai_ms";
import { randomInt } from "crypto";
import { emailExists } from "../../../../lib/db/neon/db";

/**
 * Starts signup by sending a verification code.
 * 1. Parse the body and resolve its registered device.
 * 2. Validate the registration details.
 * 3. Send a code and return its identifier.
 */
export async function POST(request: NextRequest): Promise<Response> {
  const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
  const email = "mustafaaldhaifi@gmail.com";
  const emailFound = await emailExists(email);

  if (emailFound === false) {
    await send_email(email, "te", `رمز التحقق: ${code}\nصالح لمدة 5 دقائق.`);
  }
  // // STEP 1: Parse the request and bind it to a known device.
  // let parsed: unknown;
  // try { parsed = await request.json(); }
  // catch { return Response.json({ error: "Invalid JSON body" }, { status: 400 }); }
  // if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
  //   return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  // const body = parsed as Record<string, unknown>;
  // const installation = body.platform_id === 3 ? request.cookies.get("installation_id")?.value : body.installation_id;
  // const deviceId = await getSignupDeviceId(body.platform_id, installation);
  // if (!deviceId) return Response.json({ error: "Registered device required" }, { status: 400 });

  // // STEP 2: Validate the data for a new signup.
  // if (body.action !== undefined && body.action !== "start")
  //   return Response.json({ error: "Invalid action" }, { status: 400 });
  // const credentials = validateCredentials(body);
  // if (credentials instanceof Response) return credentials;
  // const { first_name, last_name } = body;
  // if (typeof first_name !== "string" || !first_name.trim() || typeof last_name !== "string" || !last_name.trim())
  //   return Response.json({ error: "first_name and last_name are required" }, { status: 400 });

  // // STEP 3: Email the code without creating the account yet.
  // const result = await startSignup(first_name, last_name, credentials.email.trim().toLowerCase(), credentials.password, deviceId);
  // if (result.status === "exists") return Response.json({ error: "Email already registered" }, { status: 409 });
  // if (result.status === "rate_limited") return Response.json({ error: "Try again in one minute" }, { status: 429 });
  // if (result.status === "send_failed") return Response.json({ error: "Could not send verification email" }, { status: 503 });
  // return Response.json({ code_id: result.code_id, expires_in: 300 }, { status: 202 });
  return Response.json({});
}
