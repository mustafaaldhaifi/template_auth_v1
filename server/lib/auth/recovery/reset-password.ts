import type { ResetPasswordInput } from "../../../src/app/api/reset-password/schema";
import { hashValue, SCRYPT_HASH_PATTERN, verifyValue } from "../crypto/cryptoms";
import { Users_T_MS } from "../database/users";

/**
 * Verify a recovery code and replace the account password.
 * 1. Load the active challenge bound to this identifier and installation.
 * 2. Check the verification code without recording failed guesses.
 * 3. Hash the password and commit only if the verified challenge is still live.
 */
export async function resetPassword(input: ResetPasswordInput, installationId: string) {
  // STEP 1: No account ID or device row ID is accepted from the client.
  const attempt = await Users_T_MS.readRecovery(input.code_identifier, input.identifier.value, installationId, input.platform_id);
  if (!attempt || !SCRYPT_HASH_PATTERN.test(attempt.hash_code)) return false;

  // STEP 2: An incorrect code must not consume an otherwise valid request.
  if (!(await verifyValue(input.code, attempt.hash_code))) return false;

  // STEP 3: Keep both scrypt operations outside the database lock.
  return Users_T_MS.completeRecovery(attempt, await hashValue(input.new_password));
}
