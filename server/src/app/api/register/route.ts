import type { NextRequest } from "next/server";
import { renewSentCode, saveSentCode, signupVerificationEmail } from "../../../../lib/auth/signup";
import { Devices_T_MS } from "../../../../lib/auth/database/devices";
import { SentCodes_T_MS } from "../../../../lib/auth/database/sent_codes";
import { UserEmails_T_MS } from "../../../../lib/auth/database/user_emails";
import { send_email } from "../../../../lib/auth/email/emai_ms";
import { randomInt } from "crypto";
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

/**
 * Routes a registration request to renewal or new code creation.
 * 1. Validate the submitted fields.
 * 2. Try the supplied code ID, then start a new code if it did not match.
 */
export async function POST(request: NextRequest): Promise<Response> {
  // STEP 1: Read and validate the registration fields.
  const values = await readRegisterValues(request);
  if (values instanceof Response) return values;
  const code = randomInt(0, 1_000_000).toString().padStart(6, "0");

  return process(values, code);
}

/**
 * Renews a matching expired code or returns its existing ID.
 * 1. Match the code to the device, email, and signup payload.
 * 2. Renew only an expired unused code and email the replacement.
 */
async function process_with_sent_code_id(values: RegisterValues, coding_id: string, code: string): Promise<Response | null> {
  const { installation_id, email, first_name, last_name } = values;
  // STEP 1: Find the code for this registration and device.
  const deviceId = await Devices_T_MS.read(installation_id ?? "-1");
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
  return Response.json({ installation_id, coding: coding_id });
}

/**
 * Sends a new signup code when the email has no active code.
 * 1. Check the email and find or create its device.
 * 2. Save and deliver a code when the latest one is no longer valid.
 */
async function process(values: RegisterValues, code: string): Promise<Response> {
  const { installation_id, platform_id, email, device_detail, first_name, last_name, password } = values;
  let code_identifier = undefined;

  // STEP 1: Look up the email and device.
  if ((await UserEmails_T_MS.read(email)) === null) {
    const deviceId = await Devices_T_MS.getOrCreate(installation_id ?? "-1", platform_id, device_detail);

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
  return Response.json({ installation_id, code_identifier });
}
