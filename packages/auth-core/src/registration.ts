import type { CodeResponse, DeviceDetail } from "@mustafaaldhaifi/auth-types";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { create_random as createRandom, hashValue, SCRYPT_HASH_PATTERN, verifyValue } from "./crypto/password";
import { signupNameSchema } from "./validation/request";
import type { CodeDependencies, CodeSender, Contact, SentCodeRow, SignupPayload } from "./ports";

const SIGNUP_CODE_TYPE = "signup";

const signupPayloadSchema = z.object({
  username: z.string().optional(),
  first_name: signupNameSchema,
  last_name: signupNameSchema,
  password_hash: z.string().regex(SCRYPT_HASH_PATTERN),
});

export type RegistrationResult =
  | ({ success: true } & CodeResponse<Date>)
  | {
      success: false;
      error:
        | "USERNAME_TAKEN"
        | "EMAIL_REGISTERED"
        | "PHONE_REGISTERED"
        | "CODE_NOT_FOUND"
        | "PHONE_UNAVAILABLE"
        | "DELIVERY_FAILED";
    };

type Input = { identifier: Contact };
type RegisterInput = Input & {
  username?: string;
  first_name: string;
  last_name: string;
  password: string;
  code_identifier?: string;
  platform_id: number;
  device_detail: DeviceDetail;
};
type ResendCodeInput = Input & { code_identifier: string };
type VerifyCodeInput = ResendCodeInput & { code: string };

export function createRegistration({
  devices, codes, phoneInbox, getCodeSender, expirationMinutes, isPhoneRegistered, isEmailReserved, isUsernameTaken, completeSignup,
}: CodeDependencies & {
  phoneInbox: string | null;
  isUsernameTaken?(username: string): Promise<boolean>;
  isPhoneRegistered(phone: string): Promise<boolean>;
  isEmailReserved(email: string): Promise<boolean>;
  // Consume the verified code and create the account in the same transaction.
  completeSignup(record: SentCodeRow, payload: SignupPayload): Promise<"CREATED" | "INVALID_CODE" | "PHONE_REGISTERED" | "EMAIL_REGISTERED" | "USERNAME_TAKEN" | "USERNAME_REQUIRED" | "USERNAME_INVALID">;
}) {
  async function isIdentifierRegistered({ type, value }: RegisterInput["identifier"]) {
    if (type === "phone") return isPhoneRegistered(value);
    return isEmailReserved(value);
  }

  async function matchesSignupPayload(payload: SentCodeRow["payload"], values: RegisterInput) {
    if (payload?.username !== values.username || payload?.first_name !== values.first_name || payload.last_name !== values.last_name)
      return false;
    return (
      typeof payload.password_hash === "string" && verifyValue(values.password, payload.password_hash)
    );
  }

  /**
   * Starts or resumes signup for a validated identifier and installation.
   * 1. Reject unavailable phone delivery and existing accounts before writing device records.
   * 2. Resolve the device and reject unrelated code IDs.
   * 3. Reuse the latest active code only for matching signup details.
   * 4. Send only a stored replacement and expire it if delivery fails.
   */
  async function processRegistration(
    values: RegisterInput,
    installationId: string,
  ): Promise<RegistrationResult> {
    const { identifier, code_identifier: codeId } = values;
    const { type, value } = identifier;

    // STEP 1: Check delivery and account availability before creating a device.
    if (type === "phone" && !phoneInbox) return { success: false, error: "PHONE_UNAVAILABLE" };
    if (await isIdentifierRegistered(identifier)) {
      return { success: false, error: type === "email" ? "EMAIL_REGISTERED" : "PHONE_REGISTERED" };
    }

    if (values.username && await isUsernameTaken?.(values.username)) {
      return { success: false, error: "USERNAME_TAKEN" };
    }

    // STEP 2: An older ID may identify a retry, but only the latest code can be reused.
    const deviceId = await devices.getOrCreate(
      installationId,
      values.platform_id,
      values.device_detail,
    );
    const latest = await codes.readLatest(value, deviceId, SIGNUP_CODE_TYPE);
    if (codeId !== undefined && codeId !== latest?.id) {
      const requested = await codes.read({
        id: codeId,
        identifier: value,
        type: SIGNUP_CODE_TYPE,
        device_id: deviceId,
      });
      if (!requested) return { success: false, error: "CODE_NOT_FOUND" };
    }

    // STEP 3: Recheck expiry after the asynchronous password comparison.
    if (
      latest &&
      !latest.used &&
      (type === "email" || latest.payload?.phone_inbox === phoneInbox) &&
      latest.expire_after.getTime() > Date.now() &&
      (await matchesSignupPayload(latest.payload, values)) &&
      latest.expire_after.getTime() > Date.now()
    ) {
      return { success: true, code_identifier: latest.id, expire_at: latest.expire_after };
    }

    // STEP 4: Skip issuance for unsupported delivery channels.
    const sender = getCodeSender(type);
    if (!sender) return { success: false, error: "PHONE_UNAVAILABLE" };
    const code = createRandom();
    const replacement = await saveSentCode(value, deviceId, SIGNUP_CODE_TYPE, code, {
      ...(values.username && { username: values.username }),
      first_name: values.first_name,
      last_name: values.last_name,
      password_hash: await hashValue(values.password),
      ...(type === "phone" && { phone_inbox: phoneInbox }),
    });
    if (!replacement) return { success: false, error: "DELIVERY_FAILED" };
    return deliverSignupCode(sender, value, code, replacement);
  }

  /**
   * Deliver through the selected channel and preserve failure cleanup.
   * 1. Send the code using the supplied implementation.
   * 2. Expire only the failed version, or return its public metadata on success.
   */
  async function deliverSignupCode(
    sender: CodeSender,
    value: string,
    code: string,
    replacement: { id: string; hash_code: string; expire_after: Date },
  ) {
    // STEP 1: The sender owns the channel, provider and message template.
    try {
      await sender.send(value, code);
    } catch {
      // STEP 2: An overlapping resend may already have replaced this hash.
      await codes.expire(replacement.id, replacement.hash_code);
      return { success: false, error: "DELIVERY_FAILED" } as const;
    }
    return { success: true, code_identifier: replacement.id, expire_at: replacement.expire_after } as const;
  }

  /**
   * Saves a sent code with the configured lifetime and returns its ID and expiry.
   * 1. Allocate a fresh code ID.
   * 2. Replace active codes or return null when issuance is no longer allowed.
   */
  async function saveSentCode(
    identifier: string,
    deviceId: number,
    type: string,
    code: string,
    payload?: Record<string, unknown>,
  ) {
    // STEP 1: Keep each issuance independently addressable.
    const id = randomUUID();

    // STEP 2: Store only the hash, never the plain code.
    return codes.replaceActive({
      id,
      hash_code: await hashValue(code),
      identifier,
      device_id: deviceId,
      type,
      payload,
      expire_after: new Date(Date.now() + expirationMinutes * 60_000),
    });
  }

  /** Renew only the version read before hashing the replacement code. */
  async function renewSentCode(record: SentCodeRow, code: string) {
    return codes.renewSignup(record, await hashValue(code));
  }

  /**
   * Resends a code for the latest signup, including an expired code.
   * 1. Require a known device and a supported delivery channel.
   * 2. Reject stale, used, incomplete, or already registered attempts.
   * 3. Rotate the code and send only if the database accepted this renewal.
   */
  async function resendSignupCode(values: ResendCodeInput, installationId: string) {
    // STEP 1: Resending must never create a new installation.
    const deviceId = await devices.read(installationId);
    if (deviceId === null) return { success: false, error: "DEVICE_REQUIRED" } as const;
    const sender = getCodeSender(values.identifier.type);
    if (!sender) return { success: false, error: "PHONE_UNAVAILABLE" } as const;

    // STEP 2: The stored payload remains the sole source of pending signup details.
    const identifier = values.identifier.value;
    const record = await codes.readLatest(identifier, deviceId, SIGNUP_CODE_TYPE);
    if (!record || record.id !== values.code_identifier || record.used ||
        (values.identifier.type === "phone" && record.payload?.phone_inbox !== phoneInbox) ||
        !signupPayloadSchema.safeParse(record.payload).success) {
      return { success: false, error: "INVALID_ATTEMPT" } as const;
    }
    if (await isIdentifierRegistered(values.identifier)) {
      return { success: false, error: values.identifier.type === "phone" ? "PHONE_REGISTERED" : "EMAIL_REGISTERED" } as const;
    }

    // STEP 3: Avoid accidentally reissuing the same code under a different salt.
    let code = createRandom();
    while (SCRYPT_HASH_PATTERN.test(record.hash_code) && await verifyValue(code, record.hash_code)) {
      code = createRandom();
    }
    const renewed = await renewSentCode(record, code);
    if (!renewed) return { success: false, error: "INVALID_ATTEMPT" } as const;
    return deliverSignupCode(sender, identifier, code, renewed);
  }

  /**
   * Verifies a signup without starting a session.
   * 1. Require a registered installation for either channel.
   * 2. Check the bound signup code and reject inactive or incorrect codes.
   * 3. Validate the saved credentials and complete the signup atomically.
   */
  async function verifySignupCode(values: VerifyCodeInput, installationId: string) {
    // STEP 1: Verification must never create a device.
    const deviceId = await devices.read(installationId);
    if (deviceId === null) return "DEVICE_REQUIRED";

    // STEP 2: Reject inactive codes and missing or mismatched phone inboxes before running scrypt.
    const record = await codes.read({
      id: values.code_identifier,
      identifier: values.identifier.value,
      device_id: deviceId,
      type: SIGNUP_CODE_TYPE,
    });
    if (!record || record.used || record.expire_after.getTime() <= Date.now() ||
        (values.identifier.type === "phone" && (!phoneInbox || record.payload?.phone_inbox !== phoneInbox)) ||
        !SCRYPT_HASH_PATTERN.test(record.hash_code) || !(await verifyValue(values.code, record.hash_code))) {
      return "INVALID_CODE";
    }

    // STEP 3: Only the stored signup can supply the username, names and the existing password hash.
    const payload = signupPayloadSchema.safeParse(record.payload);
    if (!payload.success) throw new Error("Invalid stored signup payload");
    return completeSignup(record, payload.data);
  }

  return { processRegistration, resendSignupCode, verifySignupCode, saveSentCode };
}
