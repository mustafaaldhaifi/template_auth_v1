import { ERRORS } from "./errors/codes";
import { errorResponse } from "./errors/requests";

export function createLogin<Credentials extends { action?: "restore_account" }>({ authenticateWithStrategy, restorationPrompt, accountRestoration }: {
  authenticateWithStrategy(credentials: Credentials): Promise<{ id: string; disabled: boolean } | Response | null>;
  restorationPrompt(userId: string): Promise<Response>;
  accountRestoration: boolean;
}) {
  /**
   * Resolve the account eligible for a session after the challenge succeeds.
   * 1. Run the selected strategy and return early on a provider response or invalid credentials.
   * 2. Check restoration eligibility before returning the verified user ID.
   */
  async function authenticateLogin(credentials: Credentials): Promise<string | Response> {
    // STEP 1: Preserve provider responses, including rate limits and account linking prompts.
    const user = await authenticateWithStrategy(credentials);
    if (user instanceof Response) return user;
    if (!user) return errorResponse(ERRORS.AUTH_INVALID_CREDENTIALS);

    // STEP 2: Offer confirmation only when restoration is enabled and reject restoration for active accounts.
    if (user.disabled) {
      if (!accountRestoration) return errorResponse(ERRORS.ACCOUNT_DISABLED);
      if (!credentials.action) return restorationPrompt(user.id);
    } else if (credentials.action) {
      return errorResponse(ERRORS.ACCOUNT_DISABLED);
    }
    return user.id;
  }

  return { authenticateLogin };
}
