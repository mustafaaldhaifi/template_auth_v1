import type { NextRequest } from "next/server";
import {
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
  });
}

/**
 * Runs the current email-delivery check for an unregistered address.
 * 1. Check whether the email and registered device exist.
 * 2. Send a test code only when no valid signup code exists.
 */
export async function POST(request: NextRequest): Promise<Response> {
  // STEP 1: Check the email and locate the test device.
  // const installation_id = "410a74ad-f245-42ae-98e5-1a96e87950fc";
  const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
  // const email = "mustafaaldhaifi1@gmail.com";
  // const first_name = "MO";
  // const last_name = "ALD";
  // const password = await hashValue("123456");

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
  } = values;

  const emailFound = await emailExists(email);

  if (emailFound === false) {
    let deviceId = await getSignupDeviceId(installation_id);
    if (deviceId == null) {
      deviceId = await addDevice(installation_id, 3, values.device_detail);
    }

    // STEP 2: Skip another email while the latest code remains valid.
    const codeValid = await isSentCodeValid(email, deviceId, "signup");
    if (!codeValid) {
      saveSentCode(email, deviceId, "signup", code, {
        first_name,
        last_name,
        password,
      });
      await send_email(email, "te", `رمز التحقق: ${code}\nصالح لمدة 5 دقائق.`);
    }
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
