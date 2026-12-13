import type { NextRequest } from "next/server";
import { completeSignup } from "../../../../lib/auth/signup";
import { Devices_T_MS } from "../../../../lib/auth/database/devices";

/**
 * Verifies a signup code and returns the newly created user.
 * 1. Parse and validate the code request.
 * 2. Resolve the registered device.
 * 3. Redeem the code or report an invalid or expired code.
 */
export async function POST(request: NextRequest): Promise<Response> {
  // STEP 1: Require a valid JSON object with the code details.
  let parsed: unknown;
  try { parsed = await request.json(); }
  catch { return Response.json({ error: "Invalid JSON body" }, { status: 400 }); }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  const { code_id, code, email, platform_id, installation_id } = parsed as Record<string, unknown>;
  if (typeof code_id !== "string" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(code_id) ||
      typeof code !== "string" || !/^\d{6}$/.test(code) || typeof email !== "string" || !email.trim())
    return Response.json({ error: "email, code_id and six-digit code are required" }, { status: 400 });

  // STEP 2: Bind verification to the same registered device.
  const installation = platform_id === 3 ? request.cookies.get("installation_id")?.value : installation_id;
  if ((platform_id !== 1 && platform_id !== 2 && platform_id !== 3) ||
      typeof installation !== "string" ||
      !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(installation))
    return Response.json({ error: "Valid platform_id and installation_id are required" }, { status: 400 });
  const deviceId = await Devices_T_MS.read(installation);
  if (!deviceId) return Response.json({ error: "Registered device required" }, { status: 400 });

  // STEP 3: Create the user only when the code is valid.
  const user = await completeSignup(code_id, email.trim().toLowerCase(), code, deviceId);
  return user ? Response.json(user) : Response.json({ error: "Invalid or expired code" }, { status: 400 });
}
