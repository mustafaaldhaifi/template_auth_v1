import { getUser } from "../../../db/neon/db";
import { checkRateLimit } from "../../../security/rate-limiter";
import type { AuthStrategy, PasswordInput } from "./types";

export const passwordStrategy: AuthStrategy<PasswordInput> = ({ identifier, password }) =>
  checkRateLimit("login", { value: identifier.value }, () => getUser(identifier.value, password));
