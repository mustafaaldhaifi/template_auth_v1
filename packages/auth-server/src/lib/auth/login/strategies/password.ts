import { AUTH_FEATURES } from "../../../../features";
import { readPasswordAccount } from "../../../db/neon/db";
import { checkRateLimit } from "../../../security/rate-limiter";
import { verifyValue } from "../../crypto/cryptoms";
import type { AuthStrategy, PasswordInput } from "./types";

/**
 * Verify the same account across all enabled password identifiers.
 * 1. Share a counter by owner when username login is enabled.
 * 2. Reserve an attempt before password verification and return only public identity fields.
 */
export const passwordStrategy: AuthStrategy<PasswordInput> = async ({ identifier, password }) => {
  // STEP 1: Preserve legacy counters and the pre-lookup limit when usernames are disabled.
  const account = AUTH_FEATURES.usernameLogin ? await readPasswordAccount(identifier) : undefined;
  const value = account ? "account:" + account.id : identifier.value;

  // STEP 2: Unknown names and incorrect passwords have the same public response.
  return checkRateLimit("login", { value }, async () => {
    const user = AUTH_FEATURES.usernameLogin ? account : await readPasswordAccount(identifier);
    if (!user || !(await verifyValue(password, user.password_hash))) return null;
    return { id: user.id, disabled: user.disabled };
  });
};
