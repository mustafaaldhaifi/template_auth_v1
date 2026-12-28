import type { LoginInput } from "../../../../src/app/api/login/schema";
import { googleStrategy } from "./google";
import { passwordStrategy } from "./password";
import type { AuthenticationResult } from "./types";

export function authenticateWithStrategy(credentials: LoginInput): Promise<AuthenticationResult> {
  switch (credentials.provider) {
    case "google":
      return googleStrategy(credentials);
    case undefined:
      return passwordStrategy(credentials);
  }
}
