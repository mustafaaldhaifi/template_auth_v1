import type { LoginInput } from "../../../src/app/api/login/schema";
import { getUser } from "../../db/neon/db";
import { checkRateLimit } from "../../security/rate-limiter";
import { restorationPrompt } from "../account-deletion";
import { ERRORS } from "../errors/codes";
import { errorResponse } from "../errors/requests";
import { authenticateGoogle } from "../google";

/**
 * Resolve the account eligible for a session after the challenge succeeds.
 * 1. Authenticate with Google or check the password under the identifier limit.
 * 2. Forward authentication failures and enforce restoration eligibility.
 */
export async function authenticateLogin(credentials: LoginInput, privateValues: string[]): Promise<string | Response> {
  // STEP 1: Google handles its own password limit when linking an account.
  const user = credentials.provider === "google"
    ? await authenticateGoogle(credentials.id_token, credentials.link_password, !!credentials.action)
    : await checkRateLimit("login", { value: credentials.identifier.value },
        () => getUser(credentials.identifier.value, credentials.password));
  if (user instanceof Response) return user;
  if (!user) return errorResponse(ERRORS.AUTH_INVALID_CREDENTIALS);

  // STEP 2: Redact the verified ID even if reading the restoration deadline fails.
  privateValues.push(user.id);
  if (user.disabled) {
    if (!credentials.action) return restorationPrompt(user.id);
  } else if (credentials.action) {
    return errorResponse(ERRORS.ACCOUNT_DISABLED);
  }
  return user.id;
}
