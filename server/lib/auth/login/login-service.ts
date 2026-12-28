import type { LoginInput } from "../../../src/app/api/login/schema";
import { restorationPrompt } from "../account-deletion";
import { ERRORS } from "../errors/codes";
import { errorResponse } from "../errors/requests";
import { authenticateWithStrategy } from "./strategies/resolver";

/**
 * Resolve the account eligible for a session after the challenge succeeds.
 * 1. Run the selected strategy and return early on a provider response or invalid credentials.
 * 2. Check restoration eligibility before returning the verified user ID.
 */
export async function authenticateLogin(credentials: LoginInput, privateValues: string[]): Promise<string | Response> {
  // STEP 1: Preserve provider responses, including rate limits and account linking prompts.
  const user = await authenticateWithStrategy(credentials);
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
