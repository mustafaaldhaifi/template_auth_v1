import type { NextRequest } from "next/server";
import { renewSentCode, saveSentCode, signupVerificationEmail } from "../../../../lib/auth/signup";
import { Devices_T_MS } from "../../../../lib/auth/database/devices";
import { SentCodes_T_MS } from "../../../../lib/auth/database/sent_codes";
import { UserEmails_T_MS } from "../../../../lib/auth/database/user_emails";
import { send_email } from "../../../../lib/auth/email/emai_ms";
import { randomInt, randomUUID } from "crypto";
import { hashValue } from "../../../../lib/crypto/cryptoms";
import { readRequestFields } from "../../../../lib/auth/read-request-fields";
import { z } from "zod";
import { error_input } from "../../../../lib/errors/requests";

const emailSchema = z.object({ email: z.email().max(254) });

const registerFields = {
  installation_id: { type: "uuid", required: false },
  platform_id: "platform",
  first_name: { type: "string", maxLength: 80 },
  last_name: { type: "string", maxLength: 80 },
  password: { type: "string", minLength: 8, maxLength: 128 },
  device_detail: { name: { type: "string", maxLength: 100 }, os_version: { type: "string", maxLength: 50 } },
} as const;

type RegisterValues = Exclude<Awaited<ReturnType<typeof readRequestFields<typeof registerFields>>>, Response>;
type ResolvedRegisterValues = RegisterValues & { installation_id: string; email: string };

/**
 * Starts registration using its declared installation ID rule.
 * 1. Read fields, validate the email with Zod, and generate an optional ID.
 * 2. Find or create the device according to the required setting.
 * 3. Process the signup, returning a new ID in JSON or a browser cookie.
 */
export async function POST(request: NextRequest): Promise<Response> {
  // STEP 1: Validate request fields and read the email directly from the body with Zod.
  // NOTE: The clone lets both validators read the same request body.
  const emailRequest = request.clone();
  const values = await readRequestFields(request, registerFields);
  if (values instanceof Response) return values;
  const emailBody: unknown = await emailRequest.json();
  const email = emailSchema.safeParse(emailBody);
  if (!email.success) return error_input("email is invalid");
  const generated = values.installation_id === undefined;
  const installation_id = values.installation_id ?? randomUUID();

  // STEP 2: Create only for an optional installation; otherwise require an existing device.
  const deviceId = registerFields.installation_id.required === false
    ? await Devices_T_MS.getOrCreate(installation_id, values.platform_id, values.device_detail)
    : await Devices_T_MS.read(installation_id);
  if (deviceId === null) return Response.json({ error: "Registered device required" }, { status: 400 });

  // STEP 3: Process the signup and return the ID through the platform's response channel.
  const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
  const response = await process({ ...values, email: email.data.email, installation_id }, code, deviceId);
  if (generated && values.platform_id === 3) {
    const secure = request.nextUrl.protocol === "https:" ? "; Secure" : "";
    response.headers.append("Set-Cookie", `installation_id=${installation_id}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000${secure}`);
  }
  return response;
}


/**
 * Sends a new signup code when the email has no active code.
 * 1. Check the email and use the resolved device.
 * 2. Save and deliver a code when the latest one is no longer valid.
 * 3. Return the installation ID only for non-browser platforms.
 */
async function process(values: ResolvedRegisterValues, code: string, deviceId: number): Promise<Response> {
  const { installation_id, platform_id, email, first_name, last_name, password } = values;
  let code_identifier = undefined;

  // STEP 1: Look up the email before using the resolved device.
  if ((await UserEmails_T_MS.read(email)) === null) {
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
