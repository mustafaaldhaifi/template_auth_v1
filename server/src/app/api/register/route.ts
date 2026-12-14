import type { NextRequest } from "next/server";
import { renewSentCode, saveSentCode, signupVerificationEmail } from "../../../../lib/auth/signup";
import { Devices_T_MS } from "../../../../lib/auth/database/devices";
import { SentCodes_T_MS } from "../../../../lib/auth/database/sent_codes";
import { UserEmails_T_MS } from "../../../../lib/auth/database/user_emails";
import { send_email } from "../../../../lib/auth/email/emai_ms";
import { randomInt, randomUUID } from "crypto";
import { hashValue } from "../../../../lib/crypto/cryptoms";
import { readRequestFields } from "../../../../lib/auth/read-request-fields";

/** Reads and validates required registration fields. */
function readRegisterValues(request: NextRequest) {
  return readRequestFields(request, {
    installation_id: { type: "uuid", required: false },
    platform_id: "platform",
    first_name: { type: "string", maxLength: 80 },
    last_name: { type: "string", maxLength: 80 },
    password: { type: "string", minLength: 8, maxLength: 128 },
    device_detail: { name: { type: "string", maxLength: 100 }, os_version: { type: "string", maxLength: 50 } },
    email: { type: "email", maxLength: 254 },
  });
}

type RegisterValues = Exclude<Awaited<ReturnType<typeof readRegisterValues>>, Response>;
type ResolvedRegisterValues = RegisterValues & { installation_id: string };

/**
 * Starts registration with a stable installation ID.
 * 1. Validate the submitted fields and generate a missing browser installation ID.
 * 2. Process the signup and set a browser cookie for a generated ID.
 */
export async function POST(request: NextRequest): Promise<Response> {
  // STEP 1: Require a body ID for platforms 1 and 2; generate a missing browser ID.
  const values = await readRegisterValues(request);
  if (values instanceof Response) return values;
  if (values.platform_id !== 3 && values.installation_id === undefined)
    return Response.json({ error: "installation_id in the request body must be a valid UUID" }, { status: 400 });
  const installation_id = values.installation_id ?? randomUUID();
  const code = randomInt(0, 1_000_000).toString().padStart(6, "0");

  // STEP 2: Persist the signup and remember a generated browser installation ID.
  const response = await process({ ...values, installation_id }, code);
  if (values.platform_id === 3 && values.installation_id === undefined) {
    const secure = request.nextUrl.protocol === "https:" ? "; Secure" : "";
    response.headers.append("Set-Cookie", `installation_id=${installation_id}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000${secure}`);
  }
  return response;
}

/**
 * Renews a matching expired code or returns its existing ID.
 * 1. Match the code to the device, email, and signup payload.
 * 2. Renew only an expired unused code and email the replacement.
 * 3. Return the installation ID only for non-browser platforms.
 */
async function process_with_sent_code_id(values: ResolvedRegisterValues, coding_id: string, code: string): Promise<Response | null> {
  const { installation_id, platform_id, email, first_name, last_name } = values;
  // STEP 1: Find the code for this registration and device.
  const deviceId = await Devices_T_MS.read(installation_id);
  if (deviceId === null) return null;
  const sent_code = await SentCodes_T_MS.read({
    id: coding_id,
    identifier: email.trim().toLowerCase(),
    payload: { first_name, last_name },
    type: "signup",
    device_id: deviceId,
  });
  if (sent_code === null) return null;
  if (sent_code.used) return Response.json({ error: "Verification code was already used" }, { status: 409 });

  // STEP 2: Replace the expired hash and expiry in the same row.
  if (new Date(sent_code.expire_after).getTime() <= Date.now()) {
    const renewed = await renewSentCode(coding_id, code);
    if (!renewed) return Response.json({ error: "Verification code was not found" }, { status: 404 });
    try {
      const { subject, text } = signupVerificationEmail(code);
      await send_email(email, subject, text);
    } catch {
      await SentCodes_T_MS.expire(coding_id);
      return Response.json({ error: "Could not send verification code" }, { status: 503 });
    }
  }
  // STEP 3: Browser requests use the cookie for their installation ID.
  return Response.json(platform_id === 3 ? { coding: coding_id } : { installation_id, coding: coding_id });
}

/**
 * Sends a new signup code when the email has no active code.
 * 1. Check the email and find or create its device.
 * 2. Save and deliver a code when the latest one is no longer valid.
 * 3. Return the installation ID only for non-browser platforms.
 */
async function process(values: ResolvedRegisterValues, code: string): Promise<Response> {
  const { installation_id, platform_id, email, device_detail, first_name, last_name, password } = values;
  let code_identifier = undefined;

  // STEP 1: Look up the email and device.
  if ((await UserEmails_T_MS.read(email)) === null) {
    const deviceId = await Devices_T_MS.getOrCreate(installation_id, platform_id, device_detail);

    // STEP 2: Save and send a code only when none is active.
    const latestCode = await SentCodes_T_MS.readLatest(email.trim().toLowerCase(), deviceId, "signup");
    if (latestCode === null || latestCode.used || latestCode.expire_after.getTime() <= Date.now()) {
      code_identifier = await saveSentCode(email, deviceId, "signup", code, { first_name, last_name, password_hash: await hashValue(password) });
      try {
        const { subject, text } = signupVerificationEmail(code);
        await send_email(email, subject, text);
      } catch {
        await SentCodes_T_MS.expire(code_identifier);
        return Response.json({ error: "Could not send verification code" }, { status: 503 });
      }
    }
  }
  // STEP 3: Browser requests use the cookie for their installation ID.
  return Response.json(platform_id === 3 ? { code_identifier } : { installation_id, code_identifier });
}
