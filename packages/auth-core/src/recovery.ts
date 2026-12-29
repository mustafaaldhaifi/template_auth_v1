import { createHash, randomUUID } from "node:crypto";
import type { DeviceDetail } from "@mustafaaldhaifi/auth-types";
import { create_random as createRandom, hashValue, SCRYPT_HASH_PATTERN, verifyValue } from "./crypto/password";
import type { CodeDependencies, Contact, RecoveryAttempt } from "./ports";

type RecoveryRequest = { identifier: Contact; platform_id: number; device_detail?: DeviceDetail };
type ResetPasswordInput = { identifier: Contact; platform_id: number; code_identifier: string; code: string; new_password: string };

export function createRecovery({
  codes, devices, getCodeSender, expirationMinutes, recoveryCooldown, reserve, readAccount, readRecovery, completeRecovery,
}: Pick<CodeDependencies, "getCodeSender" | "expirationMinutes"> & {
  devices: Pick<CodeDependencies["devices"], "getOrCreate">;
  codes: Pick<CodeDependencies["codes"], "replaceActive" | "expire">;
  recoveryCooldown: number;
  reserve(key: string, seconds: number): Promise<boolean>;
  readAccount(contact: Contact): Promise<{ user_id: string } | undefined>;
  readRecovery(id: string, identifier: string, installationId: string, platform: number): Promise<RecoveryAttempt | null>;
  completeRecovery(attempt: RecoveryAttempt, passwordHash: string): Promise<boolean>;
}) {
  /**
   * Reserve a request without checking account existence.
   * 1. Atomically rate-limit the normalized address across installations.
   * 2. Issue the same public metadata for known and unknown addresses.
   */
  async function reserveRecovery(identifier: string) {
    // STEP 1: A rejected request must not extend the current cooldown.
    const key = "forgot-password:" + createHash("sha256").update(identifier).digest("hex");
    const reserved = await reserve(key, recoveryCooldown);
    if (!reserved) return null;

    // STEP 2: Use the same deadline in the response and the stored record.
    return { code_identifier: randomUUID(), expire_at: new Date(Date.now() + expirationMinutes * 60_000) };
  }

  /**
   * Deliver a recovery code after the public response.
   * 1. Skip unsupported channels, disabled and unknown accounts before creating any device or code.
   * 2. Store an account-bound hash only if the account remains active.
   * 3. Expire this version if SMTP fails.
   */
  async function deliverRecoveryCode(
    input: RecoveryRequest,
    installationId: string,
    attempt: { code_identifier: string; expire_at: Date },
  ) {
    // STEP 1: Avoid exposing lookup or mail latency to the requester.
    const { type, value } = input.identifier;
    const sender = getCodeSender(type);
    if (!sender) return;
    const account = await readAccount(input.identifier);
    if (!account) return;

    // STEP 2: Recovery codes cannot be redeemed by the signup verification handler.
    const deviceId = await devices.getOrCreate(installationId, input.platform_id, input.device_detail);
    const code = createRandom();
    const record = await codes.replaceActive({
      id: attempt.code_identifier,
      hash_code: await hashValue(code),
      identifier: value,
      device_id: deviceId,
      type: "forgot-password",
      payload: { user_id: account.user_id },
      expire_after: attempt.expire_at,
    });

    if (!record) return;

    // STEP 3: Never invalidate a newer request on delivery failure.
    try {
      await sender.send(value, code, "recovery");
    } catch {
      await codes.expire(record.id, record.hash_code);
      throw new Error("Recovery code delivery failed");
    }
  }

  /**
   * Verify a recovery code and replace the account password.
   * 1. Load the active challenge bound to this identifier and installation.
   * 2. Check the verification code without recording failed guesses.
   * 3. Hash the password and commit only if the verified challenge is still live.
   */
  async function resetPassword(input: ResetPasswordInput, installationId: string) {
    // STEP 1: No account ID or device row ID is accepted from the client.
    const attempt = await readRecovery(input.code_identifier, input.identifier.value, installationId, input.platform_id);
    if (!attempt || !SCRYPT_HASH_PATTERN.test(attempt.hash_code)) return false;

    // STEP 2: An incorrect code must not consume an otherwise valid request.
    if (!(await verifyValue(input.code, attempt.hash_code))) return false;

    // STEP 3: Keep both scrypt operations outside the database lock.
    return completeRecovery(attempt, await hashValue(input.new_password));
  }

  return { reserveRecovery, deliverRecoveryCode, resetPassword };
}
