import type { NextRequest } from "next/server";
import { saveSentCode, signupVerificationEmail } from "../../../../lib/auth/signup";
import { Devices_T_MS } from "../../../../lib/auth/database/devices";
import { SentCodes_T_MS } from "../../../../lib/auth/database/sent_codes";
import { UserEmails_T_MS } from "../../../../lib/auth/database/user_emails";
import { send_email } from "../../../../lib/auth/email/emai_ms";
import { randomUUID } from "crypto";
import { create_random, hashValue } from "../../../../lib/crypto/cryptoms";
import { z } from "zod";
import { error_input } from "../../../../lib/errors/requests";
import { nonBlank, readJsonBody, UUID_PATTERN } from "../../../../lib/validate/request";
import { resolveInstallationId } from "../../../../lib/auth/resolve-installation-id";

const is_optional_installation_id = true;
const type = "signup";
//
const registerSchema = z.object({
  installation_id: z.string().regex(UUID_PATTERN).optional(),
  code_identifier: z.string().regex(UUID_PATTERN).optional(),
  platform_id: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  first_name: nonBlank(80),
  last_name: nonBlank(80),
  password: nonBlank(128).min(8),
  device_detail: z.object({ name: nonBlank(100), os_version: nonBlank(50) }),
  email: z.email().max(254),
});

type ResolvedRegisterValues = z.infer<typeof registerSchema> & { installation_id: string };

/**
 * Starts registration using its declared installation ID rule.
 * 1. Read JSON, select the installation source, and validate fields with Zod.
 * 2. Generate a missing installation ID and find or create its device.
 * 3. Process the signup, returning a new ID in JSON or a browser cookie.
 */
export async function POST(request: NextRequest): Promise<Response> {
  // STEP 1: Read the body and validate the selected installation ID and all fields.
  const parsed = await readJsonBody(request);
  if (parsed instanceof Response) return parsed;
  const body = parsed.body as Record<string, unknown>;
  ///
  const selectedId = resolveInstallationId(request, body, is_optional_installation_id);
  if (selectedId instanceof Response) return selectedId;
  const result = registerSchema.safeParse({ ...body, installation_id: selectedId });

  if (!result.success) {
    const field = result.error.issues[0]?.path.join(".") || "JSON body";
    return error_input(`${field} is invalid`);
  }
  const values = result.data;

  // STEP 2: Create a missing optional installation ID and resolve its device.
  const generated = values.installation_id === undefined;
  const installation_id = values.installation_id ?? randomUUID();
  const deviceId = await Devices_T_MS.getOrCreate(
    installation_id,
    values.platform_id,
    values.device_detail,
  );

  // STEP 3: Process the signup and return the ID through the platform's response channel.
  const response = await process({ ...values, installation_id }, deviceId);
  if (generated && values.platform_id === 3) {
    const secure = request.nextUrl.protocol === "https:" ? "; Secure" : "";
    response.headers.append(
      "Set-Cookie",
      `installation_id=${installation_id}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000${secure}`,
    );
  }
  return response;
}

/**
 * Returns an active signup code or sends a replacement.
 * 1. Reject an existing account and locate the requested or latest code.
 * 2. Create and email a code when no active code is available.
 * 3. Return the code ID and expiry for the selected platform.
 */
async function process(values: ResolvedRegisterValues, deviceId: number): Promise<Response> {
  const { installation_id, platform_id, email, first_name, last_name, password, code_identifier } = values;

  // STEP 1: Reject registered emails and resolve the code for this device.
  if ((await UserEmails_T_MS.read(email)) !== null) {
    return Response.json({ error: "Email already registered" }, { status: 409 });
  }
  const identifier = email.trim().toLowerCase();
  const sent_code = code_identifier === undefined
    ? await SentCodes_T_MS.readLatest(identifier, deviceId, type)
    : await SentCodes_T_MS.read({ id: code_identifier, identifier, type, device_id: deviceId });
  if (code_identifier !== undefined && sent_code === null) {
    return error_input("code_identifier was not found");
  }

  // STEP 2: Save and deliver a replacement only when the selected code is unusable.
  let codeResult: { id: string; expire_after: Date };
  if (sent_code === null || sent_code.used || sent_code.expire_after.getTime() <= Date.now()) {
    const code = create_random(6);
    codeResult = await saveSentCode(email, deviceId, type, code, {
      first_name,
      last_name,
      password_hash: await hashValue(password),
    });
    try {
      const { subject, text } = signupVerificationEmail(code);
      await send_email(email, subject, text);
    } catch {
      await SentCodes_T_MS.expire(codeResult.id);
      return Response.json({ error: "Could not send verification code" }, { status: 503 });
    }
  } else {
    codeResult = sent_code;
  }

  // STEP 3: Include the installation ID in JSON for non-browser platforms.
  const codeResponse = { code_identifier: codeResult.id, expire_at: codeResult.expire_after };
  return Response.json(platform_id === 3 ? codeResponse : { installation_id, ...codeResponse });
}
