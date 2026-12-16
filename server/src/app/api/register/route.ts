import type { NextRequest } from "next/server";
import { saveSentCode, signupVerificationEmail } from "../../../../lib/auth/signup";
import { Devices_T_MS } from "../../../../lib/auth/database/devices";
import { SentCodes_T_MS } from "../../../../lib/auth/database/sent_codes";
import { UserEmails_T_MS } from "../../../../lib/auth/database/user_emails";
import { UserPhones_T_MS } from "../../../../lib/auth/database/user_phones";
import { send_email } from "../../../../lib/auth/email/emai_ms";
import { randomUUID } from "crypto";
import { create_random, hashValue } from "../../../../lib/crypto/cryptoms";
import { z } from "zod";
import { error_input } from "../../../../lib/errors/requests";
import { nonBlank, readJsonBody, UUID_PATTERN } from "../../../../lib/validate/request";
import { resolveInstallationId } from "../../../../lib/auth/resolve-installation-id";

const is_optional_installation_id = true;
const type = "signup";
///
const emailSchema = z.email().max(254);
const phoneSchema = z.string().regex(/^\+[1-9]\d{1,14}$/);
///
const registerSchema = z.object({
  installation_id: z.string().regex(UUID_PATTERN).optional(),
  code_identifier: z.string().regex(UUID_PATTERN).optional(),
  platform_id: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  first_name: nonBlank(80),
  last_name: nonBlank(80),
  password: nonBlank(128).min(8),
  device_detail: z.object({ name: nonBlank(100), os_version: nonBlank(50) }),
  identifier: z.union([emailSchema, phoneSchema]),
});
///
type ResolvedRegisterValues = z.infer<typeof registerSchema> & { installation_id: string };

/**
 * Starts registration using its declared installation ID rule.
 * 1. Validate JSON and the email or phone identifier.
 * 2. Generate a missing installation ID and find or create its device.
 * 3. Process the signup, returning a new ID in JSON or a browser cookie.
 */
export async function POST(request: NextRequest): Promise<Response> {
  // STEP 1: Validate the body and identifier.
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
 * 2. Create a code and use the available delivery channel.
 * 3. Return the code ID and expiry for the selected platform.
 */
async function process(values: ResolvedRegisterValues, deviceId: number): Promise<Response> {
  const { installation_id, platform_id, first_name, last_name, password, code_identifier } = values;
  const identifier = values.identifier.trim();
  const isEmail = emailSchema.safeParse(identifier).success;
  const is_phone = phoneSchema.safeParse(identifier).success;

  const lookupIdentifier = isEmail ? identifier.toLowerCase() : identifier;

  // STEP 1: Reject an identifier already registered through its matching table.
  if (isEmail) {
    if ((await UserEmails_T_MS.read(lookupIdentifier)) !== null)
      return Response.json({ error: "Email already registered" }, { status: 409 });
  } else if (is_phone) {
    if ((await UserPhones_T_MS.read(lookupIdentifier)) !== null) {
      return Response.json({ error: "Phone already registered" }, { status: 409 });
    }
  } else {
    return Response.json({ error: "Invalid Identifier" }, { status: 501 });
  }

  const sent_code =
    code_identifier === undefined
      ? await SentCodes_T_MS.readLatest(lookupIdentifier, deviceId, type)
      : await SentCodes_T_MS.read({
          id: code_identifier,
          identifier: lookupIdentifier,
          type,
          device_id: deviceId,
        });
  if (code_identifier !== undefined && sent_code === null) {
    return error_input("code_identifier was not found");
  }

  // STEP 2: Save and deliver a replacement only when the selected code is unusable.
  let codeResult: { id: string; expire_after: Date };
  if (sent_code === null || sent_code.used || sent_code.expire_after.getTime() <= Date.now()) {
    const code = create_random(6);
    codeResult = await saveSentCode(lookupIdentifier, deviceId, type, code, {
      first_name,
      last_name,
      password_hash: await hashValue(password),
    });
    try {
      if (isEmail) {
        const { subject, text } = signupVerificationEmail(code);
        await send_email(lookupIdentifier, subject, text);
      } else {
        // NOTE: Replace this branch with phone code delivery when available.
        await SentCodes_T_MS.expire(codeResult.id);
        return Response.json({ error: "Phone verification is not available yet" }, { status: 501 });
      }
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
