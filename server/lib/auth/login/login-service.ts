import { createLogin } from "@musta/auth-core";
import { AUTH_FEATURES } from "../../../../shared/auth-features";
import { restorationPrompt } from "../account-deletion";
import { authenticateWithStrategy } from "./strategies/resolver";

export const { authenticateLogin } = createLogin({
  authenticateWithStrategy,
  restorationPrompt,
  accountRestoration: AUTH_FEATURES.accountRestoration,
});
