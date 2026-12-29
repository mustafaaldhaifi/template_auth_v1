import { createSessions } from "@mustafaaldhaifi/auth-core";
import { SERVER_CONFIG } from "../../config/constants";
import { ACCESS_SECONDS, createJWT } from "../jwt/jwtms";
import { AuthSessions_T_MS } from "../database/auth_sessions";

export const { issueSession, rotateSession } = createSessions({
  sessions: AuthSessions_T_MS,
  signAccessToken: createJWT,
  accessSeconds: ACCESS_SECONDS,
  lifetimeSeconds: SERVER_CONFIG.session.lifetimeSeconds,
});
