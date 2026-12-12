import type { NextRequest } from "next/server";
import {
  expireSentCode,
  get_sent_code,
  getSignupDeviceId,
  isSentCodeValid,
  renewSentCode,
  saveSentCode,
} from "../../../../lib/auth/signup";
import { send_email } from "../../../../lib/auth/email/emai_ms";
import { randomInt } from "crypto";
import { addDevice, emailExists } from "../../../../lib/db/neon/db";
import { hashValue } from "../../../../lib/crypto/cryptoms";
import { readRequestFields } from "../../../../lib/auth/read-request-fields";

/** Reads and validates required registration fields. */
function readRegisterValues(request: NextRequest) {
  return readRequestFields(request, {
    installation_id: { type: "uuid" },
    platform_id: "platform",
    first_name: { type: "string", maxLength: 80 },
    last_name: { type: "string", maxLength: 80 },
    password: { type: "string", minLength: 8, maxLength: 128 },
    device_detail: {
      name: { type: "string", maxLength: 100 },
      os_version: { type: "string", maxLength: 50 },
    },
    email: { type: "email", maxLength: 254 },
    coding_id: { type: "uuid", required: false },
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

  // STEP 2: Reuse the matched code ID or follow the new-code path.
  if (values.coding_id !== undefined) {
    const response = await process_with_sent_code_id(values, values.coding_id, code);
    if (response !== null) return response;
  }
  return process_without_sent_code_id(values, code);
}

/**
 * Renews a matching expired code or returns its existing ID.
 * 1. Match the code to the device, email, and signup payload.
 * 2. Renew only an expired unused code and email the replacement.
 */
async function process_with_sent_code_id(
  values: RegisterValues,
  coding_id: string,
  code: string,
): Promise<Response | null> {
  const { installation_id, email, first_name, last_name } = values;
  // STEP 1: Find the code for this registration and device.
  const deviceId = await getSignupDeviceId(installation_id);
  if (deviceId === null) return null;
  const sent_code = await get_sent_code(coding_id, email, { first_name, last_name }, "signup", deviceId);
  if (sent_code === null) return null;
  if (sent_code.used)
    return Response.json({ error: "Verification code was already used" }, { status: 409 });

  // STEP 2: Replace the expired hash and expiry in the same row.
  if (new Date(sent_code.expire_after).getTime() <= Date.now()) {
    const renewed = await renewSentCode(coding_id, email, deviceId, "signup", code);
    if (!renewed)
      return Response.json({ error: "Verification code was already renewed" }, { status: 409 });
    try { await send_email(email, "te", `رمز التحقق: ${code}\nصالح لمدة 5 دقائق.`); }
    catch {
      await expireSentCode(coding_id);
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
async function process_without_sent_code_id(values: RegisterValues, code: string): Promise<Response> {
  const { installation_id, platform_id, email, device_detail, first_name, last_name, password } = values;
  let coding = "-1";

  // STEP 1: Look up the email and device.
  if (!(await emailExists(email))) {
    let deviceId = await getSignupDeviceId(installation_id);
    if (deviceId === null) deviceId = await addDevice(installation_id, platform_id, device_detail);

    // STEP 2: Save and send a code only when none is active.
    if (!(await isSentCodeValid(email, deviceId, "signup"))) {
      coding = await saveSentCode(email, deviceId, "signup", code, {
        first_name,
        last_name,
        password_hash: await hashValue(password),
      });
      try { await send_email(email, "te", `رمز التحقق: ${code}\nصالح لمدة 5 دقائق.`); }
      catch {
        await expireSentCode(coding);
        return Response.json({ error: "Could not send verification code" }, { status: 503 });
      }
    }
  }
  return Response.json({ installation_id, coding });
}
