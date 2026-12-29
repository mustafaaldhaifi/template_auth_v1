import { authenticateGoogle } from "../../google";
import type { AuthStrategy, GoogleInput } from "./types";

// NOTE: Google applies its own password limit when linking an existing account.
export const googleStrategy: AuthStrategy<GoogleInput> = ({ id_token, link_password, action, username }) =>
  authenticateGoogle(id_token, link_password, !!action, username);
