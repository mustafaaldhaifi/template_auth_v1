import type { NextRequest } from "next/server";
import {
  get_sent_code,
  getSignupDeviceId,
  isSentCodeValid,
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

/**
 * Runs the current email-delivery check for an unregistered address.
 * 1. Check whether the email and registered device exist.
 * 2. Send a test code only when no valid signup code exists.
 */
export async function POST(request: NextRequest): Promise<Response> {
  const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
  let coding = "-1";

  const values = await readRegisterValues(request);
  if (values instanceof Response) return values;
  const {
    installation_id,
    platform_id,
    email,
    device_detail,
    first_name,
    last_name,
    password,
    coding_id, // sent_code_id
  } = values;

  if (coding_id !== undefined) {
    let deviceId = await getSignupDeviceId(installation_id);
    if (deviceId !== null) {
      const sent_code = await get_sent_code(
        coding_id,
        email,
        device_detail,
        "signup",
        deviceId,
      );
      if (sent_code !== null) {
        
      }
    }
  }

  const emailFound = await emailExists(email);

  if (emailFound === false) {
    let deviceId = await getSignupDeviceId(installation_id);
    if (deviceId == null) {
      deviceId = await addDevice(installation_id, 3, device_detail);
    }

    // STEP 2: Skip another email while the latest code remains valid.
    const codeValid = await isSentCodeValid(email, deviceId, "signup");

    
    if (!codeValid) {
      let hashed_password = hashValue(password);
      coding = await saveSentCode(email, deviceId, "signup", code, {
        first_name,
        last_name,
        hashed_password,
      });
      await send_email(email, "te", `رمز التحقق: ${code}\nصالح لمدة 5 دقائق.`);
    }
  }

  return Response.json({ installation_id, coding });
}
